<?php
namespace Amelvin\FloorPlanStudio;
defined( 'ABSPATH' ) || exit;
?>
<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Amelvin Floor Plan Studio</title>
<base href="<?php echo esc_url( asset( '' ) ); ?>">
<?php document_styles( array( 'studio', 'wordpress' ) ); ?>
</head><body data-lang="<?php echo 'pt' === substr( get_locale(), 0, 2 ) ? 'pt' : 'en'; ?>" data-rest="<?php echo esc_url( rest_url( API . '/plans' ) ); ?>" data-nonce="<?php echo esc_attr( wp_create_nonce( 'wp_rest' ) ); ?>">
<header><div class="studio-brand"><span class="studio-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 4h16v16H4zm0 7h7v9m0-16v3h9m-5 4v9"/></svg></span><div><strong>Floor Plan Studio</strong><small>WordPress</small></div></div>
  <nav><button id="myPlans">My plans</button><button id="new" hidden>+ New plan</button>
    <button id="wideEditor" aria-label="Full screen" title="Full screen"><svg viewBox="0 0 24 24"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5"/></svg></button>
  </nav>
</header>
<main>
  <div id="notification" role="status" hidden></div>
  <section id="library" hidden>
    <div class="shelf-head">
      <div><div class="eyebrow">Floor Plan Studio</div><h1>My plans</h1></div>
      <input id="filterPlans" type="search" class="search" aria-label="Filter plans by event name" placeholder="Search events">
    </div>
    <div id="shelf" aria-live="polite"></div>
    <button id="resume" hidden>Return to editor</button>
    <div class="howto"><strong>Using a plan on your site</strong><p>Open a plan, review the visitor preview and publish it. Copy the shortcode into a Shortcode block on any page. Publishing an update keeps the same shortcode.</p></div>
  </section>
<section id="setup" class="import-shell" aria-labelledby="importTitle">
  <div class="import-side">
    <div class="import-step"><span>01</span> Import <span class="step-divider"></span> <span>02</span> Review <span class="step-divider"></span> <span>03</span> Publish</div>
    <h1 id="importTitle">Create a floor plan<span>.</span></h1><p id="replacing" class="notice" hidden></p>
    <p class="import-lede">Turn a Momentus DWG into an interactive exhibition map. Add Excel only if you want to check dimensions and enrich exhibitor details.</p>
    <div class="import-sources">
      <section class="file-card" id="dwgCard" data-file="dwg" aria-labelledby="dwgHeading">
        <div class="file-tile" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 3.5h10l4 4V20a.5.5 0 0 1-.5.5h-13A.5.5 0 0 1 5 20zM15 3.5V8h4M8 11h8v6H8zM11 11v3h5"/></svg></div>
        <div class="file-body"><div class="file-heading"><h2 id="dwgHeading">Floor plan</h2><span class="file-badge required">Required</span></div>
        <p id="dwgHelp">Momentus DWG · AC1032 · up to 15 MB</p>
        <input id="dwg" class="sr-only" type="file" accept=".dwg" tabindex="-1" aria-label="Floor plan DWG" aria-describedby="dwgHelp dwgMessage">
        <div class="file-pick"><button id="browseDwg" type="button" class="file-button">Choose DWG</button><span class="drop-tip">or drop it here</span></div>
        <div id="dwgReady" class="file-ready" hidden><div><strong id="dwgName"></strong><small id="dwgSize"></small></div><button id="clearDwg" type="button" aria-label="Remove DWG">Remove</button></div>
        <p class="file-msg" id="dwgMessage" aria-live="polite"></p></div>
      </section>
      <section class="file-card" id="excelCard" data-file="excel" aria-labelledby="excelHeading">
        <div class="file-tile sheet" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="1"/><path d="M4 10h16M4 14.5h16M10 10v9M15 10v9"/></svg></div>
        <div class="file-body"><div class="file-heading"><h2 id="excelHeading">Exhibitor workbook</h2><span class="file-badge">Optional</span></div>
        <p id="excelHelp">Booth EVP spreadsheet · XLSX · up to 15 MB</p>
        <input id="excel" class="sr-only" type="file" accept=".xlsx" tabindex="-1" aria-label="Exhibitor workbook XLSX" aria-describedby="excelHelp excelMessage">
        <div class="file-pick"><button id="browseExcel" type="button" class="file-button">Add Excel</button><span class="drop-tip">or drop it here</span></div>
        <div id="excelReady" class="file-ready" hidden><div><strong id="excelName"></strong><small id="excelSize"></small></div><button id="clearExcel" type="button" aria-label="Remove Excel">Remove</button></div>
        <p class="file-msg" id="excelMessage" aria-live="polite"></p></div>
      </section>
    </div>
    <label class="event-field" for="event"><span>Event name <small>Optional</small></span><input id="event" placeholder="Uses the DWG filename if left blank" maxlength="100"></label>
    <div class="import-actions"><button id="import" class="primary" type="button" disabled><span id="importButtonText">Reconstruct floor plan</span> <span aria-hidden="true">→</span></button><button type="button" id="returnPlan" hidden>Return to current plan</button></div>
    <div class="json-alt"><button type="button" class="text-btn" id="openJson">Open a reviewed JSON file</button><input id="loadJson" type="file" accept=".json,application/json" hidden></div>
<div id="busy" role="status" aria-live="polite"></div><div id="error" class="danger import-error" role="alert"></div>
    <details class="format-help"><summary>Which files can I use?</summary><p>Use a Momentus DWG exported in AC1032 format. The current reader supports closed, straight-edged booth outlines and selected CAD layers. If you have a Booth EVP workbook, add it to check dimensions, sectors, and publication status.</p></details>
    <div class="local-note"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2"/></svg><span>DWG and Excel files stay on this device. Saving sends the reconstructed plan to WordPress. Only publication makes it public.</span></div>
  </div>
  <aside class="sample-side" aria-label="Preview the studio">
    <div class="sample-kicker"><span></span> WORKSPACE PREVIEW</div>
    <div class="sample-art" aria-hidden="true">
      <div class="sample-art-top"><span><i></i><i></i><i></i></span><b>Sample exhibition</b><em>2D</em></div>
      <svg viewBox="0 0 410 304" preserveAspectRatio="xMidYMid meet">
        <defs><pattern id="studioGrid" width="15" height="15" patternUnits="userSpaceOnUse"><path d="M15 0H0V15" fill="none" stroke="#315361" stroke-width=".7"/></pattern></defs>
        <path d="M27 29H383M27 278H383M57 12V290M354 12V290" stroke="#547581" stroke-width="1" stroke-dasharray="3 5"/>
        <rect x="57" y="29" width="297" height="249" rx="9" fill="#192f3e" stroke="#60858c" stroke-width="1.5"/>
        <rect x="62" y="34" width="287" height="239" fill="url(#studioGrid)"/>
        <g fill="#234a52" stroke="#508e87" stroke-width="1.2">
          <rect x="78" y="49" width="64" height="47" rx="2"/><rect x="78" y="107" width="64" height="47" rx="2"/><rect x="78" y="165" width="64" height="49" rx="2"/>
          <rect x="165" y="49" width="61" height="47" rx="2"/><rect x="236" y="49" width="97" height="47" rx="2"/><rect x="165" y="131" width="74" height="64" rx="2"/>
          <rect x="251" y="131" width="82" height="64" rx="2"/><rect x="165" y="225" width="66" height="34" rx="2"/><rect x="241" y="225" width="42" height="34" rx="2"/><rect x="293" y="225" width="40" height="34" rx="2"/>
        </g>
        <path d="M99 243H152V113H291" fill="none" stroke="#8fdac4" stroke-width="2" stroke-linecap="round" stroke-dasharray="4 5"/>
        <circle cx="98" cy="243" r="6" fill="#8fdac4"/>
        <rect x="250" y="130" width="84" height="66" rx="3" fill="#91d9bd" stroke="#d4f7e6" stroke-width="1.5"/>
        <rect x="244" y="124" width="96" height="78" rx="5" fill="none" stroke="#91d9bd" stroke-width="1" stroke-dasharray="3 3"/>
        <g fill="#bad4d4" font-family="system-ui,sans-serif" font-size="10" font-weight="650" text-anchor="middle">
          <text x="110" y="76">A01</text><text x="110" y="133">A02</text><text x="110" y="193">A03</text><text x="195" y="76">B01</text><text x="286" y="76">B02</text>
          <text x="202" y="166">B03</text><text x="292" y="166" fill="#173832" font-size="14">C01</text><text x="198" y="246">C02</text><text x="263" y="246">C03</text><text x="313" y="246">C04</text>
        </g>
      </svg>
      <div class="sample-art-bottom"><span>Illustrative drawing</span><span>Stand C01 selected</span></div>
    </div>
    <h2>See the finished workspace.</h2>
    <p>Explore a sample map, switch views, adjust layers, and try the PDF and image export.</p>
    <button id="trySample" type="button">Open sample plan <span aria-hidden="true">→</span></button>
    <small>Fictional data. No files needed.</small>
  </aside>
</section>

<section id="review" hidden>
  <div class="plan-bar">
    <div class="plan-identity"><div class="eyebrow" id="eventTitle" tabindex="-1"></div>
      <label class="sr-only" for="planName">Event name</label>
      <input id="planName" maxlength="100" placeholder="Event name" required>
    </div>
    <div class="plan-tools">
      <button id="exportPdf" type="button">Export plan</button>
      <button id="savePlan" type="button">Save draft</button>
      <button id="previewPlan" type="button">Preview</button>
      <button id="publishPlan" class="primary" type="button">Publish…</button>
    </div>
  </div>
  <div class="subbar">
    <div id="stats" class="statbar"></div>
    <button type="button" id="replaceFile" class="text-btn">Replace drawing</button>
  </div>
  <div class="notice" role="status" id="matchWarning" hidden></div>
  <div id="liveInfo" hidden></div>
  <div class="options">
    <details id="checks"><summary>Import review</summary><ul id="warnings"></ul></details>
    <details id="downloads"><summary>JSON &amp; offline viewer</summary>
      <div class="actions">
        <label><input type="checkbox" id="approval"> I have reviewed the selected content</label>
        <button id="json">Export reviewed JSON</button>
        <button id="downloadViewer">Download standalone viewer</button>
      </div>
    </details>
    <label class="names-toggle"><input type="checkbox" id="includeNames" checked> Include names and sectors in exports and the public map</label>
  </div>
<dialog id="pdfDialog" aria-labelledby="pdfTitle">
<div class="pdf-head"><div><div class="eyebrow">Export · 2D plan</div><h2 id="pdfTitle">Preview and choose area</h2></div><button id="closePdf" type="button" aria-label="Close preview">Close</button></div>
<div class="pdf-body">
<div class="pdf-visual"><div class="area-presets" role="group" aria-label="Export area">
<button id="cropPavilion" type="button">Pavilion</button><button id="cropCurrent" type="button">Current zoom</button><button id="cropReset" type="button">Full drawing</button><button id="inspectArea" type="button" aria-pressed="false">Inspect frame</button>
</div><canvas id="pdfCanvas" width="640" height="420" aria-label="Floor plan preview; drag to select the export area"></canvas><p id="frameHint" class="note">Drag to draw a custom frame, or use the fields below. The gray area is excluded.</p>
<div class="pdf-numbers"><label>Left % <input id="cropX" type="number" min="0" max="99.5" step="0.1" value="0"></label><label>Top % <input id="cropY" type="number" min="0" max="99.5" step="0.1" value="0"></label><label>Width % <input id="cropW" type="number" min="0.5" max="100" step="0.1" value="100"></label><label>Height % <input id="cropH" type="number" min="0.5" max="100" step="0.1" value="100"></label></div>
</div>
<div class="pdf-options">
<div class="pdf-paper"><label>Paper <select id="pdfPaper"><option>A4</option><option>A3</option></select></label><label>Orientation <select id="pdfOrientation"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label></div>
<label class="export-label-mode">Labels <select id="pdfLabelDensity"><option value="smart">Smart fit</option><option value="numbers">Prioritize booth numbers</option></select></label>
<fieldset id="pdfLayers" class="layer-list"><legend>Layers in export</legend></fieldset>
<button id="syncPdfLayers" type="button">Match visible layers</button>
<div id="includeLegendControl" class="legend-option" hidden><label>DWG legend
<select id="legendPlacement" aria-describedby="legendPlacementHelp"><option value="off">Do not include</option><option value="original">Same sheet · original position</option><option value="separate">Separate page / panel</option></select></label>
<p id="legendPlacementHelp" class="note">Optional. Put the legend below the pavilion, where it is in the DWG.</p></div><label class="pdf-confirm"><input id="pdfApproved" type="checkbox"> I reviewed this area and its selected layers</label>
<div class="export-buttons"><button id="makePdf" class="primary" type="button" disabled>Download PDF</button><button id="makePng" type="button" disabled>Save PNG</button><button id="printFrame" type="button" disabled>Print</button></div><p id="pdfNote" class="note pdf-note" role="status"></p>
</div>
</div></dialog><details id="showCADLegend" class="cad-legend" hidden><summary>Original DWG legend</summary><p class="note">To show the text on the 2D map, turn on DWG legend text under Layers. In Export plan, choose the original position or a separate page.</p><canvas id="cadLegendCanvas" width="920" height="450" aria-label="Original drawing legend"></canvas></details><div id="mobile-nav"><button id="mobileMap">Map</button><button id="mobileList">Exhibitors</button></div></section><section id="workspace" hidden data-view="map"><aside id="directory" class="side card"><h2>Exhibitors</h2><input class="search" id="search" placeholder="Name or booth number" aria-label="Search exhibitors"><select id="sector" class="search" aria-label="Sector" hidden></select><div id="count" class="note"></div><div id="list"></div></aside><div class="map card"><div class="toolbar"><button id="mode2">2D</button><button id="mode3" class="active">3D</button><button id="rotL" aria-label="Rotate left">↶</button><button id="rotR" aria-label="Rotate right">↷</button><button id="zoomIn" aria-label="Zoom in">+</button><button id="zoomOut" aria-label="Zoom out">−</button><button id="reset">Reset</button><div class="spacer"></div><label class="note"><input id="stands" type="checkbox" checked> Stands</label><label class="note"><input id="arch" type="checkbox" checked> Building</label><label class="note"><input id="labels" type="checkbox" checked> Labels</label></div><details class="plan-controls" id="appearance"><summary>Map appearance</summary>
<div class="palette-row"><label>Color template <select id="palette" aria-describedby="paletteHelp">
<option value="studio">Studio teal</option><option value="dwg">Original DWG colors</option><option value="mono">Classic black &amp; white</option><option value="blueprint">Blueprint</option><option value="sand">Warm neutral</option><option value="contrast">High contrast</option><option value="custom" disabled>Custom colors</option>
</select></label><span id="paletteSwatches" aria-hidden="true"></span></div>
<p class="note palette-help" id="paletteHelp" role="status"></p><div class="style-grid">
<label>Label content<select id="labelMode"><option value="number">Booth number</option><option value="name">Exhibitor name</option><option value="both">Number and name</option></select></label>
<label>Label detail<select id="labelDensity"><option value="smart">Smart fit</option><option value="numbers">Prioritize booth numbers</option></select></label><label>Label size <output id="textSizeValue" for="textSize">11 px</output><input id="textSize" type="range" min="7" max="24" step="1" value="11"></label>
<label>Line thickness <output id="lineWidthValue" for="lineWidth">1×</output><input id="lineWidth" type="range" min="0.5" max="3" step="0.1" value="1"></label>
<label>Label color<input id="textColor" type="color" value="#294a49"></label>
<label>Stand fill<input id="standColor" type="color" value="#c9e2dd"></label>
<label>Other spaces<input id="spaceColor" type="color" value="#e9dfc5"></label>
<label>Stand outline<input id="lineColor" type="color" value="#83aaa3"></label>
<label>Building lines<input id="buildingColor" type="color" value="#bac9c8"></label>
<label>Map background<input id="bgColor" type="color" value="#eff4f3"></label>
</div><div class="style-footer"><button id="resetStyle" type="button">Reset appearance</button><span class="note">Appearance only. DWG shapes and dimensions are unchanged.</span></div></details><details class="plan-controls" id="technicalPanel">
<summary>Layers <span class="layer-badge" id="layerBadge"></span></summary>
<div class="layer-panel">
<div class="layer-head"><div><strong>Front to back</strong><p class="note">Move a layer up to bring it forward. Changes apply in 2D and to your PDF preview.</p></div><button id="resetStack" type="button">Reset order &amp; opacity</button></div>
<div id="mapTechnical" class="layer-stack" role="list" aria-label="Map layers"></div><div id="layerStatus" class="sr-only" role="status"></div>
</div></details><div class="canvas-wrap"><canvas id="map" tabindex="0" aria-label="Interactive floor plan"></canvas></div><div class="map-note">Drag to move · Shift + drag to rotate · Scroll or pinch to zoom · Select a stand. 3D heights are illustrative.</div></div><aside class="side card" id="profile"><div class="eyebrow">Exhibitor profile</div><div id="profileBody"><p>Select a stand or search for an exhibitor.</p></div></aside></section>
</main>
<dialog id="publicPreview" aria-labelledby="previewHeading">
  <div class="preview-head"><h2 id="previewHeading">Visitor preview</h2><button id="closePreview">Close</button></div>
  <iframe id="previewIframe" title="Visitor preview" allowfullscreen></iframe>
</dialog>
<dialog class="modal" id="confirmPublish" aria-labelledby="publishHeading">
  <div class="eyebrow">WordPress</div>
  <h2 id="publishHeading">Publish this plan?</h2>
  <p id="publishSummary"></p>
  <div id="publicLayers"></div>
  <p id="publishDescription"></p>
  <p class="notice" id="cadAlert"></p>
  <label class="approval"><input type="checkbox" id="confirmReview"> I have checked the map and have permission to publish this content.</label>
  <div class="actions">
    <button id="cancelPublish">Cancel</button><button id="finalPublish" class="primary" disabled>Publish</button>
  </div>
  <p class="danger" id="publishProblem" role="alert"></p>
</dialog>
<dialog class="modal" id="liveDialog" aria-labelledby="liveHeading">
  <div class="eyebrow">Published</div>
  <h2 id="liveHeading">Your map is live</h2>
  <p>Paste this into a Shortcode block on your WordPress page.</p>
  <div id="liveActions"></div>
  <div class="actions"><button id="closeLive" class="primary">Done</button></div>
</dialog>
<?php document_scripts( array( 'cad', 'excel', 'pdf', 'map', 'editor', 'preview', 'import', 'wordpress' ) ); ?>
</body></html>
