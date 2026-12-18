<?php
namespace Amelvin\FloorPlanStudio;

defined( 'ABSPATH' ) || exit;

/** A plan is drawing data, never user-supplied markup, JavaScript, or a CAD binary. */
final class Schema {
    private const TECH = array(
        'SUSPENSOES' => 'Rigging', 'MODULOS3X3' => '3 × 3 modules', 'EXTINÇÃO' => 'Fire safety',
        'CALEIRAS' => 'Gutters', 'BOOTH_AREA' => 'Stand areas', 'BOOTH_DIMENSION' => 'Stand dimensions',
        'EDIFÍCIO_ARCS' => 'Building arcs and circles', 'CAD_NOTES' => 'CAD annotations',
        'CAD_LEGEND_TEXT' => 'DWG legend text',
    );

    private static function check( $ok, $message = 'Invalid plan data. Check the file and try again.' ) {
        if ( ! $ok ) {
            throw new \InvalidArgumentException( esc_html( $message ) );
        }
    }

    private static function items( $data, $max = 50000 ) {
        self::check( is_array( $data ) && count( $data ) <= $max );
        $i = 0;
        foreach ( $data as $key => $_ ) {
            self::check( $key === $i++ );
        }
        return $data;
    }

    private static function text( $value, $limit = 800 ) {
        self::check( is_string( $value ) && strlen( $value ) <= $limit );
        return trim( preg_replace( '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $value ) );
    }

    private static function number( $value, $min = -1.0e11, $max = 1.0e11 ) {
        self::check( ( is_float( $value ) || is_int( $value ) ) && is_finite( $value ) && $value >= $min && $value <= $max, 'Invalid coordinate or style value.' );
        return $value;
    }

    private static function point( $p ) {
        self::check( is_array( $p ) && isset( $p[0], $p[1] ) && count( $p ) === 2 );
        self::number( $p[0] );
        self::number( $p[1] );
        return $p;
    }

    // Validate coordinates without creating a second copy of every CAD point.
    private static function path( $path, $minimum = 2 ) {
        self::check( is_array( $path ) && count( $path ) >= $minimum );
        foreach ( self::items( $path, 10001 ) as $p ) {
            self::point( $p );
        }
        return $path;
    }

    private static function geometry( $paths ) {
        foreach ( self::items( $paths ) as $p ) {
            self::path( $p );
        }
        return $paths;
    }

    private static function color( $v ) {
        return is_string( $v ) && ( 'foreground' === $v || preg_match( '/^#[\da-f]{6}$/iD', $v ) ) ? $v : null;
    }

    private static function colors( $colors ) {
        return array_map( array( __CLASS__, 'color' ), self::items( $colors ) );
    }

    private static function labels( $labels ) {
        $result = array();
        foreach ( self::items( $labels, 15000 ) as $label ) {
            self::check( is_array( $label ) );
            $result[] = array(
                'text' => self::text( $label['text'] ?? '', 4096 ),
                'point' => self::point( $label['point'] ?? null ),
                'height' => self::number( $label['height'] ?? 300, 0, 100000 ),
                'rotation' => self::number( $label['rotation'] ?? 0 ),
                'color' => self::color( $label['color'] ?? null ),
            );
        }
        return $result;
    }

    private static function appearance( $a ) {
        self::check( is_array( $a ) );
        $style = array( 'overrides' => array() );
        foreach ( array(
            'labelMode' => array( 'number', 'name', 'both' ),
            'labelDensity' => array( 'smart', 'numbers' ),
            'palette' => array( 'studio', 'dwg', 'mono', 'blueprint', 'sand', 'contrast' ),
        ) as $key => $choices ) {
            $style[ $key ] = in_array( $a[ $key ] ?? '', $choices, true ) ? $a[ $key ] : $choices[0];
        }
        $style['textSize'] = self::number( $a['textSize'] ?? 11, 7, 24 );
        $style['lineWidth'] = self::number( $a['lineWidth'] ?? 1, 0.5, 3 );
        $overrides = self::items( $a['overrides'] ?? array(), 6 );
        foreach ( array( 'textColor', 'standColor', 'spaceColor', 'lineColor', 'buildingColor', 'bgColor' ) as $key ) {
            $c = self::color( $a[ $key ] ?? null );
            if ( $c && 'foreground' !== $c ) {
                $style[ $key ] = $c;
                if ( in_array( $key, $overrides, true ) ) {
                    $style['overrides'][] = $key;
                }
            }
        }
        return $style;
    }

    public static function clean( $input ) {
        self::check( is_array( $input ) );
        $name = self::text( $input['event'] ?? '', 600 );
        self::check( '' !== $name, 'Enter an event name.' );
        $data = array(
            'event' => $name,
            'mode' => '3d' === ( $input['mode'] ?? '' ) ? '3d' : '2d',
            'angle' => self::number( $input['angle'] ?? 0 ),
            'isSample' => true === ( $input['isSample'] ?? false ),
            'appearance' => self::appearance( $input['appearance'] ?? array() ),
            'booths' => array(),
            'technical' => array(),
            'visibleTechnical' => array(),
            'layerStyle' => array( 'order' => array(), 'opacity' => array() ),
            'warnings' => array(),
        );
        foreach ( array( 'showBuilding', 'showLabels', 'showStands', 'includeNames' ) as $flag ) {
            $data[ $flag ] = true === ( $input[ $flag ] ?? false );
        }
        $used = array();
        $total = 0;
        $bounds = array( INF, INF, -INF, -INF );
        foreach ( self::items( $input['booths'] ?? null, 5000 ) as $b ) {
            self::check( is_array( $b ) );
            $code = self::text( $b['code'] ?? '', 160 );
            self::check( '' !== $code && ! isset( $used[ $code ] ), 'A stand code is missing or repeated.' );
            $used[ $code ] = true;
            $points = self::path( $b['points'] ?? null, 3 );
            $total += count( $points );
            self::check( $total <= 90000, 'This drawing has too many stand vertices.' );
            foreach ( $points as $p ) {
                $bounds[0] = min( $bounds[0], $p[0] );
                $bounds[1] = min( $bounds[1], $p[1] );
                $bounds[2] = max( $bounds[2], $p[0] );
                $bounds[3] = max( $bounds[3], $p[1] );
            }
            $booth = array(
                'code' => $code, 'points' => $points, 'area' => self::number( $b['area'] ?? 0, 0, 1.0e12 ),
                'name' => self::text( $b['name'] ?? '', 8192 ),
                'status' => self::text( $b['status'] ?? '' ),
            );
            foreach ( array( 'cadName', 'cadOutline', 'cadNumber' ) as $key ) {
                $booth[ $key ] = self::color( $b[ $key ] ?? null );
            }
            if ( isset( $b['exhibitors'] ) ) {
                $booth['exhibitors'] = array();
                $names = array();
                foreach ( self::items( $b['exhibitors'], 200 ) as $e ) {
                    self::check( is_array( $e ) );
                    $n = self::text( $e['name'] ?? '' );
                    if ( '' !== $n ) {
                        $names[] = $n;
                        $booth['exhibitors'][] = array( 'name' => $n, 'sector' => self::text( $e['sector'] ?? '' ) );
                    }
                }
                // An empty workbook match must never fall back to the original DWG name.
                $booth['name'] = implode( ' / ', $names );
            }
            $data['booths'][] = $booth;
        }
        self::check( $bounds[2] > $bounds[0] && $bounds[3] > $bounds[1], 'The drawing has no usable stands.' );
        $data['architecture'] = self::geometry( $input['architecture'] ?? array() );
        $data['architectureColors'] = self::colors( $input['architectureColors'] ?? array() );
        $data['annotations'] = self::labels( $input['annotations'] ?? array() );
        $keys = array( 'arch', 'labels', 'stands' );
        $visible = self::items( $input['visibleTechnical'] ?? array(), 30 );
        foreach ( self::items( $input['technical'] ?? array(), 30 ) as $group ) {
            $key = $group['key'] ?? '';
            self::check( is_string( $key ) && isset( self::TECH[ $key ] ) && ! in_array( $key, $keys, true ), 'Unknown or duplicate technical layer.' );
            $keys[] = $key;
            $data['technical'][] = array(
                'key' => $key, 'label' => self::TECH[ $key ],
                'paths' => self::geometry( $group['paths'] ?? array() ),
                'pathColors' => self::colors( $group['pathColors'] ?? array() ),
                'labels' => self::labels( $group['labels'] ?? array() ),
            );
            if ( in_array( $key, $visible, true ) ) {
                $data['visibleTechnical'][] = $key;
            }
        }
        $order = self::items( $input['layerStyle']['order'] ?? array(), 30 );
        foreach ( array_merge( $order, $keys ) as $key ) {
            if ( in_array( $key, $keys, true ) && ! isset( $data['layerStyle']['opacity'][ $key ] ) ) {
                $data['layerStyle']['order'][] = $key;
                $data['layerStyle']['opacity'][ $key ] = self::number( $input['layerStyle']['opacity'][ $key ] ?? 100, 0, 100 );
            }
        }
        foreach ( self::items( $input['warnings'] ?? array(), 10000 ) as $warning ) {
            $data['warnings'][] = self::text( $warning, 2000 );
        }
        if ( isset( $input['enrichment']['dimensions'] ) ) {
            $data['enrichment'] = array(
                'dimensions' => self::number( $input['enrichment']['dimensions'], 0, count( $data['booths'] ) ),
                'matched' => self::number( $input['enrichment']['matched'] ?? 0, 0, count( $data['booths'] ) ),
            );
        }
        return $data;
    }
}
