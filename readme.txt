=== Amelvin Floor Plan Studio ===
Contributors: adsonmelvin
Tags: floor plan, exhibition, trade show, event map, exhibitor directory
Requires at least: 6.3
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.0.1
License: GPL-2.0-or-later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Turn supported Momentus drawings into searchable 2D and 3D exhibition maps. Help visitors find exhibitors and share stand links.

== Description ==

Amelvin Floor Plan Studio helps exhibition organisers publish an interactive map and exhibitor directory on their own WordPress site. Visitors can search for a company or stand, switch between English and Portuguese, and share a link to a specific stand.

Try the sample exhibition in the dashboard without uploading a file. To use your own data, open a supported Momentus AC1032 DWG drawing or a Floor Plan Studio v7 JSON export. An optional Booth EVP workbook adds exhibitor details. See Import and review for the supported drawing and worksheet formats.

* Choose visible layers, labels and colours in the editor.
* Keep changes in a private draft while the previous version stays live.
* Preview the public map and review exhibitor details before publishing.
* Add the same map to several pages and update it in one place.
* Export a PDF, PNG or standalone HTML map.

Amelvin Floor Plan Studio is an independent plugin. It is not affiliated with or endorsed by Momentus. The plugin operates on your site and in the browser, without an external mapping account.

== Installation ==

1. Open Plugins > Add New Plugin > Upload Plugin in WordPress. Upload the ZIP intact, install it and activate Amelvin Floor Plan Studio.
2. Open Floor Plan Studio in the dashboard. Management is restricted to users with the manage_options capability, normally administrators.
3. Choose Open sample plan to try the controls with fictional data, or choose a supported drawing. You can also import a reviewed Floor Plan Studio v7 JSON export.
4. Review the event name, import notes, stand codes, exhibitor names and selected layers. Use Save draft for a private copy.
5. Choose Preview to check what visitors will see. Select Publish and confirm only after checking the data. A published map has its own public link immediately, even before you embed it in a page.
6. In the WordPress page editor, insert the Floor Plan Studio block. Select the published plan. The block settings control the language, starting view, height and optional stand code. Reload an already open editor after publishing a new plan.

== Shortcodes ==

You can also use Copy shortcode in My plans. Paste it into a Shortcode block, the Classic Editor or a page builder that processes WordPress shortcodes. Replace 12 with the numeric ID of your published map.

[floor_plan_studio id="12"]

[floor_plan_studio id="12" lang="pt" view="2d" height="760" stand="4A03"]

The lang option accepts pt and en. The default follows the WordPress site language, using English unless Portuguese is selected. Visitors can switch languages. The dashboard workspace uses English. The view option accepts 2d or 3d and defaults to the saved mode. Height defaults to 720 pixels and is limited to 420–1600. Stand codes are case-sensitive. The map fits the available width. Use a wide or full-width block to leave more room for the directory.

== Moving from the earlier Floor Plan Studio ZIP ==

If you installed the earlier floor-plan-studio ZIP, back up your site and deactivate that copy before activating Amelvin Floor Plan Studio. Use one version at a time. Your existing plan IDs, drafts, published links, shortcodes and blocks use the same storage and continue to work on the same WordPress site.

== Managing plans ==

In My plans, choose Edit to reopen the saved draft. Click the event name to rename it. Replace drawing lets you bring in an updated plan while keeping the same ID. Saving changes to an existing draft leaves the live map unchanged. Update live map replaces the public version for that ID, including all embeds and stand links.

Unpublish removes the public version and keeps the private draft. Delete permanently removes an unpublished draft. No autosave is performed. When two windows edit the same revision, the second save is rejected. Reopen the current plan before editing further.

== Import and review ==

* The included v7 reader targets the Momentus AC1032 DWG structure, with closed, straight-edged stands and a matching BOOTH_NUMBER per stand. It assumes millimetres. Arbitrary CAD files, curved stands, CAD plot styles, original fonts and sheet layouts are outside its scope.
* Files are limited to 15 MB each. Add one optional Booth EVP XLSX from the same event. The first worksheet must contain the headers Booth and Exhibitor - Booth Order. Codes are matched ignoring case. Verify the workbook match count before publication.
* With a workbook, eligible exhibitor rows have Confirmado in Exhibitor Status - Exhibitor, Yes in Show Banner and a non-empty exhibitor name. Unmatched stands keep their code without using a DWG company name. Without a workbook, names come from the drawing and need manual review.
* The checkbox for names and sectors controls exported and published directory information. It does not redact words in CAD notes, legends or the event title. Inspect technical layers and the legend separately. The public directory always includes stand codes and areas.
* Adjust colour templates, labels, line weights, layer visibility, order and opacity. Technical overlays and layer stacking apply to 2D. The 3D view uses illustrative heights. Pan and zoom are temporary. Map orientation and the chosen view are saved.
* Use Export plan to choose pavilion, current zoom, full drawing or a custom frame. PDF, PNG and print have their own layer selection and legend options. PDF pages use a fitted scale. A reviewed JSON or offline HTML export contains the selected public information, not a complete draft backup.

== Data and hosting ==

The DWG and XLSX are read locally in the browser. Neither source file is uploaded to the media library. Saving or publishing sends reconstructed data to the site's own WordPress REST API. Private drafts include geometry, supported annotations, eligible booth details, display preferences and review notes. The public viewer loads a separate copy containing only published fields and selected layers. Public map data is readable by anyone with the link. Restricting the page containing a block does not make its published map private.

The plugin uses the site-specific database table {prefix}fps_studio_plans and the fps_studio_schema option. Deactivation and plugin removal leave these records intact. Delete unwanted plans before removal and include the table in site backups. File exports or copies already shared cannot be recalled by unpublishing.

Use a recent browser with JavaScript, canvas, web workers and DecompressionStream for compressed XLSX files. No API key, external map service, CDN or build step is required. Serve the plugin assets from the site's own origin. Clipboard and full-screen features depend on browser permissions.

Saved requests are limited to 8 MiB of JSON and 5,000 stands, with additional bounds on geometry. Large drawings may also encounter hosting limits on request size, PHP memory or database packet size. Ensure REST access for signed-in administrators, same-site iframe support and the ability to create the table. If a caching layer serves stale maps, exclude the fps_view query parameter from full-page caching and purge affected pages after updating or unpublishing.

== Início rápido em português ==

1. Em Plugins > Adicionar novo plugin, escolha a opção de carregar um plugin. Selecione o ZIP sem o descomprimir, instale e ative.
2. Abra Floor Plan Studio. Escolha Open sample plan para experimentar ou importe o DWG do Momentus. Se usar Excel, confirme que o ficheiro Booth EVP corresponde ao pavilhão e ao evento.
3. Verifique os stands, os nomes e as camadas. Save draft guarda um rascunho privado no WordPress. Preview mostra a vista do visitante.
4. Publique apenas depois de rever os dados. A planta publicada fica acessível a qualquer pessoa com a ligação, mesmo que a página onde a coloca seja privada.
5. Adicione o bloco Floor Plan Studio à página e escolha a planta. Também pode copiar o shortcode em My plans e colá-lo num bloco Shortcode. Para abrir em português, selecione Português nas opções do bloco ou acrescente lang="pt" ao shortcode.
6. Para substituir a planta mantendo a mesma ligação, escolha Edit, Replace drawing e, após a revisão, Update live map. Unpublish retira o acesso público e mantém o rascunho.

== Changelog ==

= 1.0.1 =
* Updated the directory listing, licence information and installation guidance.
* Load the map and editor assets through WordPress and use prepared identifiers for plan queries.

= 1.0.0 =
Initial WordPress release with the v7 drawing tools, private drafts, reviewed publication, an English and Portuguese viewer, a block and a shortcode.
