<?php
namespace Amelvin\FloorPlanStudio;

defined( 'ABSPATH' ) || exit;

add_action( 'init', __NAMESPACE__ . '\register_block' );
add_action( 'enqueue_block_editor_assets', __NAMESPACE__ . '\editor_choices' );

function register_block() {
    wp_register_script(
        'fps-map-block', asset( 'block.js' ),
        array( 'wp-blocks', 'wp-block-editor', 'wp-components', 'wp-element', 'wp-i18n' ), VERSION, true
    );
    register_block_type( __DIR__ . '/block', array(
        'render_callback' => static function ( $attrs ) {
            $frame = shortcode( $attrs );
            if ( '' === $frame ) {
                return '';
            }
            return '<div ' . get_block_wrapper_attributes() . '>' . $frame . '</div>';
        },
    ) );
}

function editor_choices() {
    global $wpdb;
    // The block picker uses only published titles, never draft names or administrator tokens.
    $choices = array();
    if ( get_option( 'fps_studio_schema' ) ) {
        $table = table();
        $plans = $wpdb->get_results(
            $wpdb->prepare( 'SELECT id, live_title FROM %i WHERE live IS NOT NULL ORDER BY live_title ASC, id ASC', $table )
        );
        foreach ( $plans as $plan ) {
            $choices[] = array(
                'label' => $plan->live_title . ' (#' . $plan->id . ')',
                'value' => (int) $plan->id,
                'url' => viewer_url( $plan->id ),
            );
        }
    }
    wp_add_inline_script( 'fps-map-block', 'window.fpsPublishedPlans=' . wp_json_encode( $choices, JSON_HEX_TAG | JSON_HEX_AMP ) . ';', 'before' );
}
