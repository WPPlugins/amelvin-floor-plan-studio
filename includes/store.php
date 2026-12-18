<?php
namespace Amelvin\FloorPlanStudio;

defined( 'ABSPATH' ) || exit;

/*
 * WordPress has no object API for this custom table. Read revisions straight
 * from the database so an update never relies on a stale object cache.
 * The public viewer also checks for a live copy on every request so removing
 * a map takes effect without waiting for a persistent cache to expire.
 */
function table() {
    global $wpdb;
    return $wpdb->prefix . 'fps_studio_plans';
}

function install() {
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $name = table();
    $collation = $wpdb->get_charset_collate();
    dbDelta( "CREATE TABLE $name (
        id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
        title text NOT NULL,
        booths int unsigned NOT NULL DEFAULT 0,
        updated datetime NOT NULL,
        revision bigint(20) unsigned NOT NULL DEFAULT 1,
        draft longtext NOT NULL,
        live_revision bigint(20) unsigned DEFAULT NULL,
        live_title text,
        live longtext,
        PRIMARY KEY  (id),
        KEY updated (updated)
    ) $collation;" );
    if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $name ) ) ) === $name ) {
        update_option( 'fps_studio_schema', '1', false );
    }
}

function maybe_install() {
    if ( '1' !== get_option( 'fps_studio_schema' ) ) {
        install();
    }
}

function routes() {
    foreach ( array(
        '/plans' => 'GET, POST',
        '/plans/(?P<id>[1-9]\d*)' => 'GET, POST',
        '/plans/(?P<id>[1-9]\d*)/(?P<operation>publish|unpublish|delete)' => 'POST',
    ) as $path => $methods ) {
        register_rest_route( API, $path, array(
            'methods' => $methods,
            'callback' => __NAMESPACE__ . '\handle',
            // WordPress verifies the REST nonce when cookie authentication is used.
            'permission_callback' => static function () {
                return current_user_can( CAPABILITY );
            },
        ) );
    }
}

function problem( $message, $status = 400 ) {
    return new \WP_Error( 'fps_error', $message, array( 'status' => $status ) );
}

function summary( $row ) {
    $id = (int) $row->id;
    return array(
        'id' => $id,
        'title' => $row->title,
        'booths' => (int) $row->booths,
        'revision' => (int) $row->revision,
        'updated' => str_replace( ' ', 'T', $row->updated ) . 'Z',
        'published' => null !== $row->live_revision,
        'pending' => null !== $row->live_revision && $row->live_revision !== $row->revision,
        'url' => viewer_url( $id ),
        'shortcode' => '[floor_plan_studio id="' . $id . '"]',
    );
}

function handle( \WP_REST_Request $request ) {
    $result = request_data( $request );
    if ( is_wp_error( $result ) ) {
        return $result;
    }
    $response = rest_ensure_response( $result );
    $response->header( 'Cache-Control', 'private, no-store' );
    return $response;
}

function request_data( $request ) {
    global $wpdb;
    maybe_install();
    if ( ! get_option( 'fps_studio_schema' ) ) {
        return problem( 'The plan table could not be created. Check WordPress database permissions.', 500 );
    }
    $table = table();
    $path = $request->get_url_params();
    $id = (int) ( $path['id'] ?? 0 );
    $operation = $path['operation'] ?? 'save';
    $read = 'GET' === $request->get_method() || 'HEAD' === $request->get_method();
    if ( $read && ! $id ) {
        $rows = $wpdb->get_results(
            $wpdb->prepare( 'SELECT id, title, booths, updated, revision, live_revision FROM %i ORDER BY updated DESC, id DESC', $table )
        );
        return array( 'plans' => array_map( __NAMESPACE__ . '\summary', $rows ) );
    }
    $conflict = problem( 'This plan changed in another window. Reopen it from My plans before saving again.', 409 );
    if ( $id ) {
        if ( $read || 'publish' === $operation ) {
            $row = $wpdb->get_row(
                $wpdb->prepare( 'SELECT id, title, booths, updated, revision, live_revision, draft FROM %i WHERE id = %d', $table, $id )
            );
        } else {
            $row = plan_summary_row( $id );
        }
        if ( ! $row ) {
            return problem( 'Plan not found.', 404 );
        }
        if ( $read ) {
            return array( 'item' => summary( $row ), 'plan' => json_decode( $row->draft, true ) );
        }
    }
    if ( ! $request->is_json_content_type() || strlen( $request->get_body() ) > 8 * 1024 * 1024 ) {
        return problem( 'Send a JSON plan up to 8 MB. Try a smaller drawing or fewer layers.', 413 );
    }
    $body = $request->get_json_params();
    $rev = $body['revision'] ?? 0;
    if ( ! is_int( $rev ) || ( $id && (int) $row->revision !== $rev ) ) {
        return $conflict;
    }
    $where = array( 'id' => $id, 'revision' => $rev );
    $next = $rev + 1;
    $fields = array( 'updated' => current_time( 'mysql', true ), 'revision' => $next );
    if ( 'delete' === $operation ) {
        if ( null !== $row->live_revision ) {
            return problem( 'Unpublish the map before deleting this plan.', 409 );
        }
        $ok = $wpdb->delete( $table, $where );
        return $ok ? array( 'deleted' => true ) : $conflict;
    }
    if ( 'unpublish' === $operation ) {
        $fields += array( 'live' => null, 'live_revision' => null, 'live_title' => null );
    } elseif ( 'publish' === $operation ) {
        if ( true !== ( $body['reviewed'] ?? false ) ) {
            return problem( 'Review and approve the public content first.' );
        }
        // Snapshot only the saved revision. Never trust a client-supplied "public" object.
        $draft = json_decode( $row->draft, true );
        if ( ! is_array( $draft ) || ! $draft['showStands'] || empty( $draft['layerStyle']['opacity']['stands'] ) ) {
            return problem( 'Enable stands and set their opacity above zero before publishing.' );
        }
        $fields['live'] = encode_plan( for_visitors( $draft ) );
        $fields['live_title'] = $row->title;
        $fields['live_revision'] = $next;
    } else {
        try {
            $draft = Schema::clean( $body['plan'] ?? null );
        } catch ( \InvalidArgumentException $exception ) {
            return problem( $exception->getMessage(), 422 );
        }
        $fields['title'] = $draft['event'];
        $fields['booths'] = count( $draft['booths'] );
        $fields['draft'] = encode_plan( $draft );
    }
    if ( false === ( $fields['draft'] ?? '' ) || false === ( $fields['live'] ?? '' ) ) {
        return problem( 'The plan could not be encoded.', 422 );
    }
    // Revision is in the WHERE clause as well, so a second writer cannot win after the check.
    if ( $id ) {
        $ok = $wpdb->update( $table, $fields, $where );
    } else {
        $fields['revision'] = 1;
        $ok = $wpdb->insert( $table, $fields );
        $id = (int) $wpdb->insert_id;
    }
    if ( false === $ok ) {
        return problem( 'WordPress could not write the plan. Check database permissions and the database packet size.', 500 );
    }
    if ( ! $ok ) {
        return $conflict;
    }
    $item = plan_summary_row( $id );
    if ( ! $item || (int) $item->revision !== $fields['revision'] ) {
        return $conflict;
    }
    return array( 'item' => summary( $item ) );
}

function plan_summary_row( $id ) {
    global $wpdb;
    return $wpdb->get_row(
        $wpdb->prepare( 'SELECT id, title, booths, updated, revision, live_revision FROM %i WHERE id = %d', table(), $id )
    );
}

function encode_plan( $data ) {
    return wp_json_encode( $data, JSON_HEX_TAG | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
}

// Keep the public model small and explicit. Hidden layers, validation details, and
// the draft's raw CAD annotations never travel to a visitor.
function for_visitors( $draft ) {
    $plan = array_intersect_key( $draft, array_flip( array(
        'event', 'appearance', 'showLabels', 'showStands', 'showBuilding',
        'booths', 'architecture', 'architectureColors', 'mode', 'angle', 'isSample',
    ) ) );
    foreach ( $plan['booths'] as &$booth ) {
        unset( $booth['status'] );
        if ( ! $draft['includeNames'] ) {
            unset( $booth['exhibitors'], $booth['cadName'] );
            $booth['name'] = '';
        }
    }
    unset( $booth );
    $alpha = $draft['layerStyle']['opacity'];
    if ( ! $plan['showBuilding'] || empty( $alpha['arch'] ) ) {
        $plan['showBuilding'] = false;
        $plan['architecture'] = array();
        $plan['architectureColors'] = array();
    }
    if ( empty( $alpha['labels'] ) ) {
        $plan['showLabels'] = false;
    }
    $plan['technical'] = array();
    $plan['visibleTechnical'] = array();
    foreach ( $draft['technical'] as $group ) {
        $k = $group['key'];
        if ( ! empty( $alpha[ $k ] ) && in_array( $k, $draft['visibleTechnical'], true ) ) {
            $plan['technical'][] = $group;
            $plan['visibleTechnical'][] = $k;
        }
    }
    $keys = array_merge( array( 'labels', 'stands', 'arch' ), $plan['visibleTechnical'] );
    $plan['layerStyle'] = array(
        'order' => array_values( array_intersect( $draft['layerStyle']['order'], $keys ) ),
        'opacity' => array_intersect_key( $alpha, array_flip( $keys ) ),
    );
    return $plan;
}
