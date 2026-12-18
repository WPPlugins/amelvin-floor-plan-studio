<?php
/**
 * Plugin Name: Amelvin Floor Plan Studio
 * Description: Turn supported Momentus DWG drawings and Booth EVP workbooks into searchable 2D and 3D exhibition maps. Publish with a block or shortcode.
 * Author: Amelvin
 * Version: 1.0.1
 * Requires at least: 6.3
 * Requires PHP: 7.4
 * License: GPL-2.0-or-later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain: amelvin-floor-plan-studio
 */

namespace Amelvin\FloorPlanStudio;

defined( 'ABSPATH' ) || exit;

const VERSION = '1.0.1';
const CAPABILITY = 'manage_options';
const SLUG = 'floor-plan-studio';
const API = 'floor-plan-studio/v1';

require_once __DIR__ . '/includes/store.php';
require_once __DIR__ . '/includes/schema.php';
require_once __DIR__ . '/includes/block.php';

register_activation_hook( __FILE__, __NAMESPACE__ . '\install' );
add_action( 'rest_api_init', __NAMESPACE__ . '\routes' );
add_action( 'admin_menu', __NAMESPACE__ . '\menu' );
add_action( 'admin_post_fps_editor', __NAMESPACE__ . '\editor' );
add_filter( 'query_vars', static function ( $vars ) {
    $vars[] = 'fps_view';
    return $vars;
} );
add_action( 'template_redirect', __NAMESPACE__ . '\public_viewer', 0 );
add_shortcode( 'floor_plan_studio', __NAMESPACE__ . '\shortcode' );
add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), __NAMESPACE__ . '\links' );

function links( $links ) {
    if ( current_user_can( CAPABILITY ) ) {
        array_unshift( $links, '<a href="' . esc_url( admin_url( 'admin.php?page=' . SLUG ) ) . '">' . esc_html__( 'Open Studio', 'amelvin-floor-plan-studio' ) . '</a>' );
    }
    return $links;
}

function asset( $name ) {
    return plugins_url( 'assets/' . $name, __FILE__ );
}

// Each standalone document renders only the styles and scripts it needs.
function document_styles( $files ) {
    $handles = array();
    foreach ( $files as $file ) {
        $handle = 'floor-plan-studio-' . $file;
        wp_enqueue_style( $handle, asset( $file . '.css' ), array(), VERSION );
        $handles[] = $handle;
    }
    wp_print_styles( $handles );
}

function document_scripts( $files ) {
    $handles = array();
    foreach ( $files as $file ) {
        $handle = 'floor-plan-studio-' . $file;
        wp_enqueue_script( $handle, asset( $file . '.js' ), $handles, VERSION, false );
        $handles[] = $handle;
    }
    wp_print_scripts( $handles );
}

function menu() {
    $hook = add_menu_page( 'Floor Plan Studio', 'Floor Plan Studio', CAPABILITY, SLUG, __NAMESPACE__ . '\dashboard', 'dashicons-layout', 58 );
    if ( $hook ) {
        add_action( 'admin_enqueue_scripts', static function ( $screen ) use ( $hook ) {
            if ( $screen === $hook ) {
                wp_enqueue_style( 'fps-admin', asset( 'admin.css' ), array(), VERSION );
            }
        } );
    }
}

function dashboard() {
    if ( ! current_user_can( CAPABILITY ) ) {
        return;
    }
    maybe_install();
    printf(
        '<div class="fps-dashboard"><h1 class="screen-reader-text">Floor Plan Studio</h1><iframe title="Floor Plan Studio" src="%s" allow="clipboard-write; fullscreen"></iframe></div>',
        esc_url( admin_url( 'admin-post.php?action=fps_editor' ) )
    );
}

// Isolate the Studio styles and keyboard controls from the dashboard and other plugins.
function editor() {
    if ( ! current_user_can( CAPABILITY ) ) {
        wp_die( esc_html__( 'Administrator access is required.', 'amelvin-floor-plan-studio' ), '', array( 'response' => 403 ) );
    }
    nocache_headers();
    header( 'Content-Type: text/html; charset=UTF-8' );
    send_nosniff_header();
    send_frame_options_header();
    require __DIR__ . '/includes/editor.php';
    exit;
}

function viewer_url( $id ) {
    return add_query_arg( 'fps_view', (int) $id, home_url( '/' ) );
}

function shortcode( $attributes ) {
    global $wpdb;
    $args = shortcode_atts( array( 'id' => '', 'height' => 720, 'lang' => 'auto', 'view' => '', 'stand' => '' ), $attributes, 'floor_plan_studio' );
    $id = (int) $args['id'];
    if ( $id < 1 || ! preg_match( '/^[1-9][0-9]*$/D', (string) $args['id'] ) || ! get_option( 'fps_studio_schema' ) ) {
        return '';
    }
    $table = table();
    $title = $wpdb->get_var( $wpdb->prepare( 'SELECT live_title FROM %i WHERE id = %d AND live IS NOT NULL', $table, $id ) );
    if ( null === $title ) {
        return '';
    }
    $url = viewer_url( $id );
    if ( in_array( $args['lang'], array( 'en', 'pt' ), true ) ) {
        $url = add_query_arg( 'fps_lang', $args['lang'], $url );
    }
    if ( in_array( $args['view'], array( '2d', '3d' ), true ) ) {
        $url = add_query_arg( 'fps_mode', $args['view'], $url );
    }
    if ( '' !== trim( $args['stand'] ) ) {
        $url .= '#stand=' . rawurlencode( sanitize_text_field( $args['stand'] ) );
    }
    $height = max( 420, min( 1600, (int) $args['height'] ) );
    return sprintf(
        '<iframe class="fps-viewer" title="%s" src="%s" width="100%%" height="%d" style="display:block;width:100%%;max-width:100%%;height:%dpx;border:0;border-radius:14px" loading="lazy" allow="fullscreen; clipboard-write"></iframe>',
        esc_attr( $title . ' — ' . __( 'Floor plan', 'amelvin-floor-plan-studio' ) ), esc_url( $url ), $height, $height
    );
}

// Serve a read-only document. No theme scripts, REST credentials, private columns or editing controls.
function public_viewer() {
    global $wpdb;
    $raw = get_query_var( 'fps_view', null );
    if ( ! is_string( $raw ) ) {
        return;
    }
    $map = null;
    if ( preg_match( '/^[1-9][0-9]*$/D', $raw ) && (string) (int) $raw === $raw && get_option( 'fps_studio_schema' ) ) {
        $table = table();
        $map = $wpdb->get_row( $wpdb->prepare( 'SELECT live_title, live FROM %i WHERE id = %d AND live IS NOT NULL', $table, (int) $raw ) );
    }
    nocache_headers();
    send_nosniff_header();
    header( 'Content-Type: text/html; charset=UTF-8' );
    header( 'X-Robots-Tag: noindex' );
    if ( ! $map ) {
        status_header( 404 );
        echo '<!doctype html><meta charset="utf-8"><title>Floor Plan Studio</title><p>' . esc_html__( 'This floor plan is unavailable.', 'amelvin-floor-plan-studio' ) . '</p>';
        exit;
    }
    status_header( 200 );
    $lang = 'pt' === substr( get_locale(), 0, 2 ) ? 'pt' : 'en';
    ?>
    <!doctype html>
    <html lang="<?php echo esc_attr( $lang ); ?>">
    <head>
        <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <title><?php echo esc_html( $map->live_title ); ?></title>
        <?php document_styles( array( 'viewer' ) ); ?>
    </head>
    <body>
        <?php require __DIR__ . '/assets/viewer.html'; ?>
        <?php // Keep the stored JSON as text. Avoid reconstructing large geometry arrays in PHP on every view. ?>
        <textarea id="planData" hidden readonly aria-hidden="true"><?php echo esc_textarea( $map->live ); ?></textarea>
        <?php document_scripts( array( 'map', 'viewer' ) ); ?>
    </body>
    </html>
    <?php
    exit;
}
