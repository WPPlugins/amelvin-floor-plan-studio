/* Visual picker in the WordPress block editor. Both embed methods share the same PHP renderer. */
(function (wp, plans) {
  'use strict';
  const h = wp.element.createElement;
  const { useBlockProps, InspectorControls } = wp.blockEditor;
  const { SelectControl, RangeControl, PanelBody, TextControl, Placeholder } = wp.components;
  const { __ } = wp.i18n;
  const common = { __nextHasNoMarginBottom: true, __next40pxDefaultSize: true };
  function Edit({ attributes: a, setAttributes: set }) {
    const block = useBlockProps();
    const item = plans.find((p) => p.value === a.id);
    const picker = () =>
      h(SelectControl, {
        ...common,
        label: __('Published plan', 'amelvin-floor-plan-studio'),
        value: String(a.id),
        options: [
          { label: __('Select a plan…', 'amelvin-floor-plan-studio'), value: '0' },
          ...plans.map((p) => ({ label: p.label, value: String(p.value) })),
        ],
        onChange: (v) => set({ id: Number(v) }),
      });
    if (!item) {
      return h(
        'div',
        block,
        h(
          Placeholder,
          {
            icon: 'layout',
            label: 'Floor Plan Studio',
            instructions: plans.length
              ? __('Choose a published map.', 'amelvin-floor-plan-studio')
              : __(
                  'Publish a plan in Floor Plan Studio and reload the editor to see it here.',
                  'amelvin-floor-plan-studio'
                ),
          },
          plans.length ? picker() : null
        )
      );
    }
    const url = new URL(item.url);
    if (a.lang !== 'auto') url.searchParams.set('fps_lang', a.lang);
    if (a.view) url.searchParams.set('fps_mode', a.view);
    if (a.stand) url.hash = 'stand=' + encodeURIComponent(a.stand.trim());
    return h(
      'div',
      block,
      h(
        InspectorControls,
        null,
        h(
          PanelBody,
          { title: 'Floor Plan Studio' },
          picker(),
          h(SelectControl, {
            ...common,
            label: __('Language', 'amelvin-floor-plan-studio'),
            value: a.lang,
            options: [
              { value: 'auto', label: __('Site language', 'amelvin-floor-plan-studio') },
              { value: 'pt', label: 'Português' },
              { value: 'en', label: 'English' },
            ],
            onChange: (lang) => set({ lang }),
          }),
          h(SelectControl, {
            ...common,
            label: __('Initial view', 'amelvin-floor-plan-studio'),
            value: a.view,
            options: [
              { value: '', label: __('Saved view', 'amelvin-floor-plan-studio') },
              { value: '2d', label: '2D' },
              { value: '3d', label: '3D' },
            ],
            onChange: (view) => set({ view }),
          }),
          h(RangeControl, {
            ...common,
            label: __('Map height (px)', 'amelvin-floor-plan-studio'),
            value: a.height,
            min: 420,
            max: 1600,
            step: 10,
            allowReset: false,
            onChange: (height) => set({ height }),
          }),
          h(TextControl, {
            ...common,
            label: __('Start at stand (optional)', 'amelvin-floor-plan-studio'),
            value: a.stand,
            onChange: (stand) => set({ stand }),
          })
        )
      ),
      h('iframe', {
        title: item.label,
        src: url.href,
        width: '100%',
        height: a.height,
        tabIndex: -1,
        style: {
          display: 'block',
          border: 0,
          width: '100%',
          height: a.height + 'px',
          pointerEvents: 'none',
          borderRadius: '14px',
        },
      })
    );
  }
  wp.blocks.registerBlockType('floor-plan-studio/map', {
    apiVersion: 3,
    title: 'Floor Plan Studio',
    category: 'embed',
    icon: 'layout',
    keywords: ['stand', 'exhibitors', 'planta'],
    edit: Edit,
    save: () => null,
  });
})(window.wp, window.fpsPublishedPlans || []);
