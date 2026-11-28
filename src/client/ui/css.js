/**
 * ui/css.js — authored module of the Digital Earth client half.
 *
 * Motion-move target of the v1.x client.js monolith: the artifact is rebuilt with
 * `npm run build:client` and client.js is never edited by hand.
 */

import { VECTOR_CSS } from './vector-css.js'
import { VISION_CSS } from './vision-css.js'
import { SELECTION_QUESTION_CSS } from './selection-question-css.js'
import { PARSE_CSS } from './parse-css.js'
import { RASTER_TIMELINE_CSS } from './raster-timeline-css.js'
import { COMPARE_CSS } from './compare-css.js'
import { LAYERS_CSS } from './layers-css.js'

    const CSS = `
.mv-root{position:relative;flex:1 1 0;min-height:0;overflow:hidden;background:var(--mv-bg);color:var(--mv-text);font:12px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;--mv-z-rail:9;--mv-z-popover:40;--mv-z-toast:60;--mv-z-modal:100;--mv-console-top:10px;--mv-console-right:10px;--mv-console-gap:4px;--mv-console-width:max-content;--mv-bg:var(--dsw-alias-bg-base,#fff);--mv-text:var(--dsw-alias-label-primary,#0f1115);--mv-dim:var(--dsw-alias-label-secondary,#5b6068);--mv-line:var(--dsw-alias-border-l2,#0000001a);--mv-accent:var(--dsw-alias-state-business-primary,#4176e6);--mv-profile-line:#1d4ed8;--mv-profile-design:#c2610a;--mv-lift:var(--dsw-alias-interactive-bg-hover,#2631480f);--mv-glass:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 88%,transparent);--mv-glass-strong:var(--dsw-alias-bg-layer-1,#fff);--mv-input:var(--dsw-alias-interactive-bg-hover,#2631480f);--mv-shadow:0 8px 28px rgba(15,23,42,.18);--mv-danger:var(--dsw-alias-state-error-primary,#d33b3b);--mv-fg:var(--mv-text);--mv-surface-hi:var(--dsw-alias-bg-layer-2,#0f172a);--mv-line-strong:var(--dsw-alias-border-l1,#7dd3fc);--mv-attrib:rgba(255,255,255,.62);--mv-attrib-shadow:0 1px 2px rgba(0,0,0,.6);--mv-overlay:transparent;--mv-scrim:rgba(24,34,50,.28)}
.mv-root[data-mv-scheme="dark"]{--mv-attrib:rgba(255,255,255,.62);--mv-attrib-shadow:0 1px 2px rgba(0,0,0,.6);--mv-overlay:transparent;--mv-scrim:rgba(3,7,13,.62);color-scheme:dark}
.mv-root[data-mv-scheme="light"]{color-scheme:light;--mv-scrim:rgba(24,34,50,.28)}
/* Confirmation dialog: narrow, explains the scope, safe default focused. */
.mv-dialog.mv-confirm{width:min(430px,94%)}
.mv-confirm .body{padding:14px}
.mv-confirm .mv-confirm-message{margin:0;font-size:12.5px;line-height:1.6}
.mv-confirm .mv-note{margin:0;font-size:11.5px;line-height:1.55}
.mv-confirm .footer .right{flex-wrap:wrap;justify-content:flex-end}
.mv-cta.danger{background:color-mix(in srgb,var(--mv-danger) 16%,transparent);border-color:color-mix(in srgb,var(--mv-danger) 46%,transparent)}
.mv-cta.danger:hover{border-color:var(--mv-danger);background:color-mix(in srgb,var(--mv-danger) 26%,transparent)}
/* DOM fullscreen: the panel root owns the whole screen, so the flex sizing of
   the slot no longer applies and the floating chrome uses the viewport. */
.mv-root:fullscreen{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;border-radius:0}
.mv-globe{position:absolute;inset:0;background:#05080f}
.mv-globe .cesium-viewer,.mv-globe .cesium-widget,.mv-globe .cesium-widget canvas{width:100%;height:100%}
.mv-attr{position:absolute;right:10px;bottom:18px;z-index:6;font-size:10px;line-height:1.4;color:var(--mv-attrib);pointer-events:none;text-shadow:var(--mv-attrib-shadow)}
.mv-credits{position:absolute;right:10px;bottom:2px;max-width:46%;z-index:6;font-size:10px;color:var(--mv-attrib);text-align:right;line-height:1.4;text-shadow:var(--mv-attrib-shadow)}
.mv-compass{position:absolute;right:12px;bottom:42px;z-index:12;appearance:none;display:flex;align-items:center;justify-content:center;width:58px;height:58px;padding:0;border-radius:50%;border:1px solid var(--mv-line);background:color-mix(in srgb,var(--mv-bg) 72%,transparent);color:var(--mv-text);cursor:pointer;pointer-events:auto;box-shadow:0 4px 16px rgba(15,23,42,.18);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
.mv-compass svg{display:block;width:100%;height:100%}
.mv-compass-rose{transform-origin:28px 28px;transition:transform .08s linear}
.mv-compass:hover{border-color:var(--mv-accent)}
.mv-compass:focus-visible{outline:2px solid var(--mv-accent);outline-offset:2px}
@media (max-width:420px){.mv-compass{width:50px;height:50px;right:8px;bottom:36px}}
.mv-glass{background:var(--mv-glass);border:.5px solid var(--mv-line);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);box-shadow:var(--mv-shadow)}
.mv-chrome{box-sizing:border-box;position:absolute;top:var(--mv-console-top,10px);right:var(--mv-console-right,10px);display:flex;flex-direction:column;align-items:stretch;width:var(--mv-console-width,max-content);max-width:calc(100% - 20px);max-height:calc(100% - 20px);z-index:12;pointer-events:none;background:var(--mv-glass);border:.5px solid var(--mv-line);border-radius:14px;box-shadow:var(--mv-shadow);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);transition:opacity .18s ease,transform .18s ease}
.mv-chrome.is-hidden{opacity:0;transform:translateY(-8px);pointer-events:none}
/* The restore handle sits exactly where the hide button was: same offsets, same
   26px hit area as .mv-top .mv-btn.icon, so hiding the console does not move the
   control the user is about to click again. */
.mv-chrome-reveal{position:absolute;top:calc(var(--mv-console-top,10px) + var(--mv-console-gap,4px));right:calc(var(--mv-console-right,10px) + var(--mv-console-gap,4px));z-index:13;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border-radius:7px;background:var(--mv-glass);color:var(--mv-text);border:.5px solid var(--mv-line);font:inherit;font-size:11.5px;cursor:pointer;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:var(--mv-shadow)}
.mv-chrome-reveal svg{color:var(--mv-accent)}
.mv-top{box-sizing:border-box;position:relative;display:flex;justify-content:flex-end;align-items:center;flex:none;width:100%;min-width:0;min-height:42px;z-index:10;pointer-events:auto;border-bottom:.5px solid var(--mv-line)}
/* 地名检索 panel body: a rail panel, not a popover, so it keeps the same
   padding rhythm and scrolling as the layers/tools panels. */
.mv-places{display:flex;flex-direction:column;gap:10px;padding:10px 12px 12px;overflow:auto;overscroll-behavior:contain;min-height:0;flex:1 1 auto}
.mv-places form,.mv-places-row{display:grid;gap:8px}
.mv-places-query{display:flex;align-items:center;gap:6px}
.mv-places input[type=text],.mv-places input[type=search],.mv-places input[type=password],.mv-places select{box-sizing:border-box;min-width:0;border:.5px solid var(--mv-line);border-radius:8px;padding:0 9px;height:32px;background:var(--mv-input);color:var(--mv-text);font:inherit;font-size:12px;transition:border-color .14s ease,background-color .14s ease,box-shadow .14s ease}
.mv-places input[type=text],.mv-places input[type=search],.mv-places input[type=password]{width:100%}
.mv-places input[type=text]:focus,.mv-places input[type=search]:focus,.mv-places input[type=password]:focus,.mv-places select:focus{outline:none;border-color:var(--mv-accent);background:var(--mv-glass-strong);box-shadow:0 0 0 2px color-mix(in srgb,var(--mv-accent) 16%,transparent)}
.mv-places-submit{flex:none;height:32px;border:0;border-radius:8px;padding:0 12px;background:var(--mv-accent);color:#fff;cursor:pointer;font:inherit;font-size:12px;font-weight:500;white-space:nowrap;transition:opacity .14s ease,filter .14s ease}
.mv-places-submit:hover:not(:disabled){filter:brightness(1.06)}
.mv-places-submit:disabled{opacity:.42;cursor:default}
.mv-places-source{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--mv-dim)}
.mv-places-source label{display:flex;align-items:center;gap:8px;flex:1;min-width:0;white-space:nowrap}
.mv-places-source select{flex:1;height:28px;border-radius:7px;padding:0 8px;font-size:11.5px}
.mv-places-status,.mv-places footer{font-size:11px;color:var(--mv-dim)}
.mv-places select option{color:var(--mv-text);background:var(--mv-glass-strong)}
.mv-places-key{display:flex;flex-direction:column;gap:7px;padding:9px 10px;border-radius:9px;border:.5px solid color-mix(in srgb,var(--mv-line) 85%,transparent);background:color-mix(in srgb,var(--mv-lift) 48%,transparent)}
.mv-places-key-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px}
.mv-places-key-head strong{font-weight:600;color:var(--mv-text);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-places-key input[type=password]{height:30px;border-radius:7px;background:var(--mv-glass-strong)}
.mv-place-link{cursor:pointer;background:none;border:0;font:inherit;font-size:11.5px;font-weight:500;padding:2px 4px;border-radius:5px;color:var(--mv-accent);white-space:nowrap}
.mv-place-link:hover{background:color-mix(in srgb,var(--mv-accent) 10%,transparent)}
.mv-places a{color:var(--mv-accent);text-decoration:none;font-size:11px;font-weight:500;white-space:nowrap}
.mv-places a:hover{text-decoration:underline}
.mv-places :focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-places-status:not(:empty){padding:7px 10px;border-radius:8px;background:color-mix(in srgb,var(--mv-lift) 55%,transparent);line-height:1.5}
.mv-places-status.is-error:not(:empty){border-left:2.5px solid var(--mv-danger);background:color-mix(in srgb,var(--mv-danger) 7%,transparent);color:color-mix(in srgb,var(--mv-danger) 72%,var(--mv-text))}
.mv-places footer{display:flex;align-items:center;gap:10px;padding-top:6px;border-top:.5px solid var(--mv-line);font-size:10.5px}
.mv-places ul{list-style:none;margin:0;padding:6px 0 0;border-top:.5px solid var(--mv-line);display:flex;flex-direction:column;gap:2px}
.mv-places-row{gap:2px;width:100%;text-align:left;padding:7px 8px;color:inherit;background:none;border:0;border-radius:8px;font:inherit;cursor:pointer;overflow-wrap:anywhere;transition:background-color .12s ease}
.mv-places-row strong{font-size:12px;font-weight:500;color:var(--mv-text)}
.mv-places-row:hover,.mv-places-row:focus-visible{background:var(--mv-lift)}
.mv-places-row span{font-size:11px;color:var(--mv-dim)}
/* Settings → 地名检索: one card per provider, same rhythm as the source rows. */
.mv-providers{display:grid;gap:9px}
.mv-src.mv-provider.on{border-color:color-mix(in srgb,var(--mv-accent) 46%,var(--mv-line))}
.mv-provider .meta span[title]{font-variant-numeric:tabular-nums}
.mv-provider-form{display:grid;gap:9px;padding:10px;border:.5px solid var(--mv-line);border-radius:9px;background:color-mix(in srgb,var(--mv-bg) 55%,transparent)}
.mv-provider-form .mv-field-hint{font-size:10.5px;line-height:1.45;color:var(--mv-dim);font-style:normal}
.mv-provider-foot{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.mv-provider-foot .mv-field-hint{flex:1 1 auto}
.mv-provider-actions{display:flex;gap:8px;justify-content:flex-end}
.mv-provider-state{font-size:11px;color:var(--mv-dim);margin:0}
.mv-provider-state.danger{color:var(--mv-danger)}
.mv-providers-add{justify-self:start}
.mv-switch{appearance:none;-webkit-appearance:none;position:relative;flex:none;width:32px;height:18px;margin:0;border:.5px solid var(--mv-line);border-radius:9px;background:color-mix(in srgb,var(--mv-dim) 26%,transparent);cursor:pointer;transition:background .15s ease,border-color .15s ease}
.mv-switch::after{content:"";position:absolute;top:1.5px;left:1.5px;width:13px;height:13px;border-radius:50%;background:var(--mv-text);transition:transform .15s ease}
.mv-switch:checked{background:var(--mv-accent);border-color:var(--mv-accent)}
.mv-switch:checked::after{transform:translateX(14px);background:#fff}
.mv-switch:disabled{opacity:.45;cursor:default}
.mv-switch:focus-visible{outline:2px solid var(--mv-accent);outline-offset:2px}
.mv-disclaimer{opacity:.85}
.mv-top.menu-open{z-index:26}
.mv-top .mv-btn,.mv-top .mv-btn.icon{width:26px;height:26px;padding:0;justify-content:center;gap:0;flex:none}
.mv-top .mv-btn-icon{margin:0}
.mv-top .mv-btn-label{display:none}
/* Destination name lives here now (it used to be a second row inside the dock),
   so the console has one title and the panel body starts right under it. */
.mv-top-head{display:flex;align-items:center;gap:5px;flex:0 1 auto;min-width:0;padding:0 6px 0 12px;overflow:hidden}
.mv-top-title{font-size:12.5px;font-weight:600;letter-spacing:-.01em;line-height:1.2;color:var(--mv-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:110px}
.mv-top-detail{font-size:11.5px;line-height:1.2;color:var(--mv-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:128px}
.mv-top-back,.mv-top-close{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;width:22px;height:22px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--mv-dim);font:inherit;font-size:15px;line-height:1;cursor:pointer}
.mv-top-close{font-size:12px}
.mv-top-back:hover,.mv-top-close:hover{background:var(--mv-lift);color:var(--mv-text)}
.mv-top-close.danger:hover{background:color-mix(in srgb,var(--mv-danger) 14%,transparent);color:var(--mv-danger)}
.mv-top .mv-sep{margin:0 2px}
.mv-top .mv-icon-btn{width:26px;height:26px}
.mv-chrome-hide{margin-left:1px}
.mv-actions{position:relative;display:flex;align-items:center;gap:2px;padding:4px 4px 4px 6px;border-radius:0;pointer-events:auto;flex:1 1 auto;flex-wrap:nowrap;justify-content:flex-end;min-width:0;row-gap:2px}
.mv-btn{appearance:none;border:0;background:transparent;color:var(--mv-dim);font:inherit;font-size:12px;line-height:1;padding:7px 9px;border-radius:7px;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}
.mv-btn:hover{background:color-mix(in srgb,var(--mv-lift) 72%,transparent);color:var(--mv-text)}
.mv-btn.on{background:color-mix(in srgb,var(--mv-accent) 26%,transparent);color:var(--mv-text)}
.mv-btn.icon{padding:7px 8px;flex:none}
.mv-btn-icon{display:inline-flex;align-items:center;justify-content:center;flex:none}
.mv-btn-label{display:inline-block}
.mv-btn:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-sep{width:1px;height:17px;background:var(--mv-line);margin:0 3px}
.mv-btn-dot{width:5px;height:5px;border-radius:999px;background:var(--mv-accent);flex:none;margin-left:1px;box-shadow:0 0 0 2px color-mix(in srgb,var(--mv-accent) 22%,transparent)}
.mv-menu{position:relative;display:inline-flex}
.mv-menu.mv-data-menu{position:static}
.mv-menu-panel{position:absolute;top:calc(100% + 6px);right:0;min-width:206px;padding:4px;border-radius:11px;z-index:26;display:flex;flex-direction:column;gap:1px;background:color-mix(in srgb,var(--mv-glass-strong) 96%,transparent)}
.mv-data-menu .mv-menu-panel{left:auto;right:4px;box-sizing:border-box;width:min(260px,calc(100vw - 24px));min-width:0;max-height:min(360px,55vh);overflow:auto;overscroll-behavior:contain}
.mv-data-menu .mv-menu-panel>*{flex-shrink:0}
.mv-menu-item{appearance:none;border:0;background:transparent;color:var(--mv-text);font:inherit;font-size:12.5px;line-height:1.55;text-align:left;padding:8px 10px;border-radius:7px;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;white-space:nowrap}
.mv-menu-item:hover{background:color-mix(in srgb,var(--mv-lift) 80%,transparent)}
.mv-menu-item:disabled{opacity:.42;cursor:default}
.mv-menu-item:disabled:hover{background:transparent}
.mv-menu-section{padding:4px 10px 2px;font-size:10.5px;line-height:1.4;letter-spacing:.04em;color:var(--mv-dim);white-space:nowrap}
/* v1.8 menu rows: displaced check, leading icon, trailing hint, danger tone.
   One slot order for every menu in the panel (数据 / 视图 / 输出 / row ⋯). */
.mv-menu-item>.mv-menu-check{flex:none;width:11px;font-size:11px;line-height:1;color:var(--mv-accent);text-align:center}
.mv-menu-item>.mv-menu-icon{flex:none;display:inline-flex;align-items:center;color:var(--mv-dim)}
.mv-menu-item:hover>.mv-menu-icon{color:var(--mv-text)}
.mv-menu-item>.mv-menu-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mv-text)}
.mv-menu-item>.mv-menu-hint{margin-left:auto;font-size:11px;color:var(--mv-dim);font-variant-numeric:tabular-nums}
.mv-menu-item.is-danger{color:var(--mv-danger)}
.mv-menu-item.is-danger>.mv-menu-label{color:var(--mv-danger)}
.mv-menu-item.is-danger>.mv-menu-icon{color:var(--mv-danger)}
.mv-menu-item.is-danger:hover{background:color-mix(in srgb,var(--mv-danger) 12%,transparent)}
.mv-actions .mv-btn-icon{display:inline-flex;align-items:center;color:var(--mv-dim);margin-right:2px}
.mv-actions .mv-btn.on .mv-btn-icon{color:var(--mv-text)}
.mv-quick{display:inline-flex;align-items:center;gap:1px;padding:2px;border-radius:8px;border:.5px solid color-mix(in srgb,var(--mv-line) 70%,transparent);background:color-mix(in srgb,var(--mv-lift) 75%,transparent)}
.mv-quick .mv-btn{border-radius:6px;transition:background-color .14s ease,color .14s ease,box-shadow .14s ease}
.mv-quick .mv-btn.on{background:var(--mv-glass-strong);color:var(--mv-accent);box-shadow:0 1px 2px rgba(15,23,42,.08)}
.mv-quick .mv-btn.on .mv-btn-icon{color:var(--mv-accent)}

.mv-menu-item .ellipsis{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-urlbar{position:absolute;top:58px;left:0;right:0;margin:0 auto;display:flex;align-items:center;gap:6px;padding:6px;border-radius:11px;z-index:12;width:min(640px,82%)}
.mv-urlbar input{flex:1;min-width:0;background:var(--mv-input);border:.5px solid var(--mv-line);color:var(--mv-text);border-radius:7px;padding:7px 9px;font:inherit;font-size:12px;outline:none}
.mv-urlbar input:focus{border-color:var(--mv-accent)}
.mv-urlbar button{appearance:none;border:.5px solid var(--mv-line);background:var(--mv-lift);color:var(--mv-text);font:inherit;font-size:12px;padding:7px 13px;border-radius:7px;cursor:pointer;flex:none}
.mv-urlbar button:hover{border-color:var(--mv-accent)}
.mv-urlbar .mv-urlbar-close{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:none;border-radius:7px;background:transparent;color:var(--mv-dim);font-size:13px;line-height:1}
.mv-urlbar .mv-urlbar-close:hover{background:color-mix(in srgb,var(--mv-lift) 80%,transparent);color:var(--mv-text)}
/* Right-hand floating column: the analysis card (Agent result) and the layer
   card share one stack so a new analysis never overlaps the layers list. */
.mv-right{box-sizing:border-box;position:relative;display:flex;flex-direction:column;gap:0;min-height:0;max-height:none;flex:1 1 auto;align-self:stretch;width:min(300px,calc(100% - 20px));z-index:auto;pointer-events:auto;overflow:visible;background:transparent;border:0;border-radius:0}
.mv-chrome .mv-right{max-width:100%}
.mv-right>*{pointer-events:auto;box-sizing:border-box;max-width:100%;z-index:var(--mv-z-rail);min-height:0;flex:0 1 auto}
/* v1.6.2 Batch D: single-active right dock.  One tab strip, one visible panel;
   every other panel stays mounted but hidden so drafts/scroll survive a switch. */
.mv-dock{padding:0;gap:0;overflow:visible}
/* A collapsed dock has no visible tray: the console header is the only thing
   left, and clicking a destination reopens the panel. Panels stay mounted. */
.mv-dock.is-collapsed{display:none}
.mv-dock-actions{display:inline-flex;align-items:center;gap:2px;flex:none;margin-left:2px}
.mv-dock-actions .mv-icon-btn{width:24px;height:24px;font-size:12px}
.mv-dock-body{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;min-width:0;padding:0}
.mv-dock-panel{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;min-width:0;overflow:hidden}
.mv-dock-panel[hidden]{display:none}
.mv-report-preview{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;min-width:0;background:var(--mv-glass)}
.mv-report-preview-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-bottom:.5px solid var(--mv-line);flex:none}
.mv-report-preview-title{font-size:12px;font-weight:600;color:var(--mv-text);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-report-preview-frame{flex:1 1 auto;min-height:0;width:100%;border:0;background:#fff}
.mv-dock-panel .in-dock{height:100%;max-height:none!important;width:100%;flex:1 1 auto;min-height:0;border-radius:0;border:0;box-shadow:none;background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;position:relative;inset:auto;top:auto;right:auto;bottom:auto;left:auto;z-index:auto}
.mv-dock-panel .in-dock>header{display:none!important}
.mv-dock-panel .in-dock>.mv-resize-handle{display:none!important}
.mv-dock-panel .in-dock.mv-analysis>.body{flex:1 1 auto;min-height:0}
.mv-dock-panel .in-dock.mv-layers .mv-data-panel{flex:1 1 auto;min-height:0}
.mv-dock-panel .in-dock.mv-tools .mv-tool-index-wrap{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.mv-dock-panel .in-dock.mv-tools .mv-tool-index{flex:none;overflow:visible}
.mv-dock-panel .in-dock.mv-toolwin>.mv-toolwin-body{flex:1 1 auto;min-height:0;overflow:auto;padding-bottom:12px}
.mv-panel-detail{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;min-width:0}
.mv-panel-empty{display:flex;flex-direction:column;gap:6px;padding:18px 16px;color:var(--mv-dim)}
.mv-panel-empty h3{margin:0;font-size:13px;color:var(--mv-text)}
.mv-panel-empty p{margin:0;font-size:12px;line-height:1.55}
.mv-panel-object{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;min-width:0;overflow:auto}
.mv-dock-card-head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:.5px solid var(--mv-line);flex:none}
.mv-dock-card-head>div{flex:1;min-width:0}
.mv-dock-card-head h3{margin:0;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-dock-card-head .eyebrow{font-size:10px;color:var(--mv-dim);letter-spacing:.04em;text-transform:uppercase}
.mv-card{background:var(--mv-glass);border:.5px solid var(--mv-line);box-shadow:var(--mv-shadow);border-radius:13px}
/* Workbench resize grips: thin transparent edges, visible only on hover/focus. */
.mv-resize-handle{position:absolute;z-index:40;touch-action:none;background:transparent;pointer-events:auto}
.mv-resize-width{top:0;bottom:0;width:8px;cursor:ew-resize}
.mv-resize-left{left:0}
.mv-resize-right{right:0}
.mv-resize-height{left:0;right:0;height:8px;cursor:ns-resize}
.mv-resize-bottom{bottom:0}
.mv-resize-corner{right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize}
.mv-resize-handle:hover,.mv-resize-handle:focus-visible{background:color-mix(in srgb,var(--mv-accent) 28%,transparent);outline:none}
.mv-resize-handle:focus-visible{box-shadow:inset 0 0 0 1px var(--mv-accent)}
.mv-tools,.mv-layers,.mv-analysis{position:relative}
.mv-layers{width:100%;min-height:0;flex:1 1 auto;display:flex;flex-direction:column;border-radius:13px;overflow:hidden}
.mv-head-actions{display:inline-flex;align-items:center;gap:2px;flex:none}
/* Tools card: functions (measure / analysis / sun / effects / views) live here,
   never in the layer card. It caps its height so the layer list keeps room. */
.mv-tools{width:100%;flex:0 1 auto;min-height:0;max-height:min(52%,400px);display:flex;flex-direction:column;border-radius:13px;overflow:hidden;container-type:inline-size}
.mv-tools>header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 10px 9px 14px;font-size:13px;font-weight:600;color:var(--mv-text);border-bottom:.5px solid var(--mv-line);flex-shrink:0}
.mv-tools.minimized>header{border-bottom:0}
.mv-tools-title{display:inline-flex;align-items:center;gap:7px;min-width:0}
.mv-tools-active-pill{min-width:0;max-width:128px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:500;color:var(--mv-accent);background:color-mix(in srgb,var(--mv-accent) 12%,transparent);border:.5px solid color-mix(in srgb,var(--mv-accent) 26%,transparent)}
.mv-tools .mv-tool-list{overflow:auto;padding:4px 10px 10px;min-height:0;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-gutter:stable}
.mv-tool-grid{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:3px 0 6px}
.mv-tool-grid .mv-cta{padding:6px 8px;font-size:11px}
/* Box-selection readout inside the Tools card (canvas gesture → area/GeoJSON). */
.mv-selection{display:flex;flex-direction:column;gap:5px;margin-top:5px}
.mv-selection .stat{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11px;color:var(--mv-dim)}
.mv-selection .stat b{color:var(--mv-text);font-weight:600;font-variant-numeric:tabular-nums}
.mv-selection-actions{display:flex;gap:5px;flex-wrap:wrap}
.mv-selection-actions .mv-cta{flex:1;min-width:0;padding:6px 8px;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mv-analysis{flex:0 1 auto;min-height:0;max-height:min(72%,460px);width:100%;max-width:100%;display:flex;flex-direction:column;overflow:hidden}
/* The chart is the first body child now; a docked (narrow) panel still gets the
   taller cap so the profile thumbnail is never squeezed to zero. */
.mv-root.mv-docked .mv-analysis{max-height:min(72%,460px)}
.mv-analysis>header{display:flex;align-items:center;gap:2px;padding:7px 7px 7px 11px;border-bottom:.5px solid var(--mv-line)}
.mv-analysis>header .title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600}
.mv-analysis .body{flex:1 1 auto;padding:8px 11px 10px;overflow:auto;display:flex;flex-direction:column;gap:5px;min-height:0}
.mv-analysis .layer{color:var(--mv-dim);font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-analysis .stat{display:flex;align-items:baseline;justify-content:space-between;gap:10px;font-size:11.5px;line-height:1.5}
.mv-analysis .stat span{flex:none;color:var(--mv-dim)}
.mv-analysis .stat b{text-align:right;font-weight:600;font-variant-numeric:tabular-nums;word-break:break-word}
.mv-analysis .chart{width:100%;height:auto;display:block;margin-top:0;border:.5px solid var(--mv-line);border-radius:8px;background:color-mix(in srgb,var(--mv-bg) 45%,transparent)}
.mv-analysis .chart text{fill:var(--mv-dim);font-size:8px}
.mv-analysis .hint{margin:2px 0 0;color:var(--mv-dim);font-size:10px;line-height:1.5}
.mv-analysis .body>.hint:last-child{margin-top:auto;padding-top:6px}
.mv-analysis .warnings{margin:0;color:var(--mv-dim);font-size:10px;line-height:1.45;word-break:break-word}
.mv-analysis .profile-tools{display:flex;flex-direction:column;gap:6px;border-top:.5px solid var(--mv-line);padding-top:7px;margin-top:3px}
.mv-analysis .profile-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.mv-analysis .profile-row select,.mv-analysis .profile-row input{background:var(--mv-input);border:.5px solid var(--mv-line);color:var(--mv-text);border-radius:6px;padding:4px 6px;font:inherit;font-size:11px;min-width:0}
.mv-analysis .profile-width{display:inline-flex;align-items:center;gap:4px;color:var(--mv-dim);font-size:10.5px}
.mv-analysis .profile-width input{width:52px}
.mv-analysis .profile-row .mv-cta{flex:1;padding:5px 6px;font-size:10.5px;white-space:nowrap}
.mv-analysis .profile-note{margin:0;color:var(--mv-dim);font-size:9.5px;line-height:1.45}
.mv-analysis .profile-chart-thumb{appearance:none;display:flex;flex-direction:column;gap:2px;width:100%;padding:0;border:0;background:transparent;text-align:right;cursor:zoom-in;flex:none}
.mv-analysis .profile-chart-hint{font-size:9.5px;color:var(--mv-dim)}
.mv-chart-modal{position:absolute;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(10,18,30,.55)}
.mv-chart-dialog{width:min(980px,94vw);max-height:90vh;display:flex;flex-direction:column;border-radius:14px;overflow:hidden;background:var(--mv-glass-strong);border:.5px solid var(--mv-line);box-shadow:var(--mv-shadow)}
.mv-chart-dialog>header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:.5px solid var(--mv-line);font-size:13px;font-weight:600}
.mv-chart-body{padding:12px;overflow:auto;background:#fff}
.mv-chart-body img{display:block;width:100%;height:auto}
.mv-chart-actions{display:flex;align-items:center;gap:8px;padding:10px 14px;border-top:.5px solid var(--mv-line);flex-wrap:wrap}
.mv-chart-note{margin-left:auto;font-size:9.5px;color:var(--mv-dim)}
.mv-layer-tabs{display:flex;gap:2px;padding:6px 8px 4px;border-bottom:.5px solid var(--mv-line)}
.mv-layer-tab{appearance:none;border:0;background:transparent;color:var(--mv-dim);font:inherit;font-size:11.5px;font-weight:600;padding:6px 10px;border-radius:7px;cursor:pointer;flex:1;white-space:nowrap}
.mv-layer-tab.on{background:color-mix(in srgb,var(--mv-accent) 16%,transparent);color:var(--mv-text)}
.mv-layer-tab:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-layer-list[hidden]{display:none}
.mv-sun{margin:8px 4px 4px;padding:8px;border:.5px solid var(--mv-line);border-radius:9px;background:color-mix(in srgb,var(--mv-bg) 40%,transparent);display:flex;flex-direction:column;gap:6px}
.mv-sun-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}
.mv-sun-toggle{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;color:var(--mv-dim);cursor:pointer}
.mv-sun-row{display:flex;align-items:center;gap:6px;font-size:10.5px;color:var(--mv-dim)}
.mv-sun-row input[type=date]{background:var(--mv-input);border:.5px solid var(--mv-line);color:var(--mv-text);border-radius:6px;padding:3px 5px;font:inherit;font-size:10.5px;min-width:0}
.mv-sun-row select{background:var(--mv-input);border:.5px solid var(--mv-line);color:var(--mv-text);border-radius:6px;padding:3px 5px;font:inherit;font-size:10.5px;min-width:0;flex:1}
.mv-sun-clock{margin-left:auto;font-variant-numeric:tabular-nums}
.mv-sun-range{width:100%}
.mv-sun-readout{display:flex;gap:10px;font-size:10.5px;color:var(--mv-dim);font-variant-numeric:tabular-nums}
.mv-sun-playback{display:flex;align-items:center;gap:6px}
.mv-sun-play{padding:3px 9px;font-size:10.5px;line-height:1.4;border-radius:6px;border:.5px solid var(--mv-line);background:var(--mv-input);color:var(--mv-text);cursor:pointer;white-space:nowrap}
.mv-sun-play.on{background:color-mix(in srgb,var(--mv-accent) 22%,transparent);border-color:color-mix(in srgb,var(--mv-accent) 55%,transparent)}
.mv-sun-speeds{display:flex;align-items:center;gap:3px;margin-left:auto}
.mv-sun-speed{padding:2px 6px;font-size:10px;line-height:1.35;border-radius:5px;border:.5px solid var(--mv-line);background:transparent;color:var(--mv-dim);cursor:pointer}
.mv-sun-speed.on{background:color-mix(in srgb,var(--mv-accent) 18%,transparent);color:var(--mv-text);border-color:color-mix(in srgb,var(--mv-accent) 50%,transparent)}
.mv-sun-checks{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
.mv-sun-check{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;color:var(--mv-dim);cursor:pointer}
.mv-sun-note{margin:0;font-size:9.5px;line-height:1.45;color:var(--mv-dim)}
.mv-sun-zone{font-size:10px;color:var(--mv-dim);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-sun-note.mv-sun-night{color:color-mix(in srgb,var(--mv-dim) 70%,var(--mv-accent) 30%)}
.mv-sun-note.mv-sun-alert{color:var(--mv-accent)}
/* Shader workbench (B3): one compact card on the left, never wider than 320px. */
.mv-shader{position:absolute;top:60px;left:10px;width:min(340px,calc(100% - 20px));max-height:calc(100% - 150px);z-index:14;display:flex;flex-direction:column;overflow:hidden;border-radius:14px;--shader-mint:#3ddc97;background:color-mix(in srgb,var(--mv-glass-strong) 94%,#0a0f15 6%);backdrop-filter:blur(14px) saturate(1.08);-webkit-backdrop-filter:blur(14px) saturate(1.08);border:.5px solid color-mix(in srgb,var(--mv-line) 65%,transparent);box-shadow:0 24px 64px rgba(2,8,20,.35)}.mv-shader>header{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:.5px solid var(--mv-line);background:linear-gradient(180deg,color-mix(in srgb,var(--shader-mint) 7%,transparent),transparent)}
.mv-shader>header .title{flex:none;font-size:13px;font-weight:650;letter-spacing:.01em}
.mv-shader>header .subtitle{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--mv-dim)}
.mv-shader .body{flex:1 1 auto;padding:12px 13px 14px;overflow:auto;display:flex;flex-direction:column;gap:11px;min-height:0}
.mv-shader .field{display:flex;flex-direction:column;gap:5px;min-width:0}
.mv-shader .field label{font-size:10.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:color-mix(in srgb,var(--mv-dim) 88%,var(--mv-text))}
.mv-shader .field select,.mv-shader .field input{background:var(--mv-input);border:.5px solid var(--mv-line);color:var(--mv-text);border-radius:8px;padding:7px 9px;font:inherit;font-size:12.5px;outline:none;min-width:0}
.mv-shader .field select:focus,.mv-shader .field input:focus{border-color:var(--shader-mint);box-shadow:0 0 0 2px color-mix(in srgb,var(--shader-mint) 18%,transparent)}
.mv-shader .target-line{margin:0;font-size:11px;line-height:1.45;color:var(--mv-dim)}
.mv-shader .params{display:grid;grid-template-columns:1fr;gap:9px}
.mv-shader .param{display:flex;flex-direction:column;gap:4px}
.mv-shader .param-head label{font-size:11px;color:var(--mv-dim)}
.mv-shader .param-controls{display:grid;grid-template-columns:1fr 62px;gap:7px;align-items:center}
.mv-shader .param .slider{appearance:none;-webkit-appearance:none;width:100%;height:4px;border-radius:3px;background:linear-gradient(90deg,color-mix(in srgb,var(--shader-mint) 55%,transparent),color-mix(in srgb,var(--shader-mint) 18%,transparent));outline:none;margin:0}
.mv-shader .param .slider::-webkit-slider-thumb{appearance:none;-webkit-appearance:none;width:13px;height:13px;border-radius:50%;background:var(--shader-mint);border:2px solid #0b1512;box-shadow:0 1px 4px rgba(0,0,0,.35);cursor:pointer}
.mv-shader .param .slider::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:var(--shader-mint);border:2px solid #0b1512;cursor:pointer}
.mv-shader .param .number{padding:5px 6px;text-align:right;font-size:11.5px}
.mv-shader .presets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:1fr;gap:8px}
.mv-shader .preset{position:relative;display:flex;flex-direction:column;gap:5px;appearance:none;border:.5px solid var(--mv-line);background:color-mix(in srgb,var(--mv-input) 82%,transparent);color:var(--mv-dim);font:inherit;font-size:11px;padding:5px;border-radius:9px;cursor:pointer;text-align:left;min-width:0}
.mv-shader .preset .thumb{display:block;height:48px;flex-shrink:0;border-radius:6px;overflow:hidden;background:#0a1018;border:.5px solid color-mix(in srgb,var(--mv-line) 60%,transparent)}
.mv-shader .preset .thumb-svg{display:block;width:100%;height:100%}
.mv-shader .preset .preset-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:1.5;color:var(--mv-dim)}
.mv-shader .preset:hover{border-color:color-mix(in srgb,var(--shader-mint) 40%,var(--mv-line));color:var(--mv-text)}
.mv-shader .preset.on{border-color:var(--shader-mint);background:color-mix(in srgb,var(--shader-mint) 12%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--shader-mint) 55%,transparent),0 6px 18px rgba(0,0,0,.25);color:var(--mv-text)}
.mv-shader .preset.on .preset-name{color:var(--mv-text);font-weight:600}
.mv-shader .order-badge{position:absolute;top:6px;right:6px;min-width:16px;height:16px;padding:0 3px;border-radius:5px;background:var(--shader-mint);color:#04241a;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(0,0,0,.3)}
.mv-shader .order{display:flex;flex-direction:column;gap:3px;border:.5px dashed color-mix(in srgb,var(--mv-line) 70%,transparent);border-radius:9px;padding:6px 7px}
.mv-shader .order-item{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--mv-text)}
.mv-shader .order-item .index{width:15px;height:15px;border-radius:4px;background:color-mix(in srgb,var(--shader-mint) 22%,transparent);color:var(--shader-mint);font-size:10px;display:flex;align-items:center;justify-content:center;flex:none}
.mv-shader .order-item .order-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-shader .order-item .mv-icon-btn{width:22px;height:22px;font-size:12px}
.mv-shader .order-item .mv-icon-btn:disabled{opacity:.3;cursor:default}
.mv-shader .live-row{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--mv-dim);cursor:pointer;user-select:none}
.mv-shader .live-row input{accent-color:var(--shader-mint);width:14px;height:14px;margin:0}
.mv-shader .row{display:flex;gap:7px}
.mv-shader .row .mv-cta{flex:1;min-width:0;padding:7px 8px;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mv-shader .row .mv-cta.on{border-color:var(--shader-mint);color:var(--shader-mint);background:color-mix(in srgb,var(--shader-mint) 12%,transparent)}
.mv-shader .row .mv-cta:disabled{opacity:.45;cursor:not-allowed}
.mv-shader .active{display:flex;flex-direction:column;gap:5px;border-top:.5px solid var(--mv-line);padding-top:9px}
.mv-shader .active b{font-size:10px;letter-spacing:.06em;color:var(--mv-dim);font-weight:600;text-transform:uppercase}
.mv-shader .active .item{display:flex;align-items:center;gap:5px;font-size:11px;line-height:1.4;min-width:0}
.mv-shader .active .item>span:first-child{min-width:0;max-width:42%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mv-text)}
.mv-shader .active .item .mv-shader-load{appearance:none;border:0;background:transparent;padding:0;margin:0;font:inherit;color:var(--mv-text);cursor:pointer;text-align:left;min-width:0;max-width:44%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:none}
.mv-shader .active .item .mv-shader-load span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-shader .active .item .mv-shader-load:hover{color:var(--shader-mint)}
.mv-shader .active .item .mv-icon-btn{width:20px;height:20px;font-size:11px}
.mv-shader .applied-tag{flex:none;font-size:9px;letter-spacing:.04em;color:#04241a;background:color-mix(in srgb,var(--shader-mint) 80%,transparent);border-radius:4px;padding:1px 4px}
.mv-shader .active .item em{flex:1;min-width:0;font-style:normal;color:var(--mv-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right}
.mv-shader .empty{color:var(--mv-dim);font-size:11px}
.mv-shader .hint{margin:0;color:var(--mv-dim);font-size:10.5px;line-height:1.5}
.mv-layers>header{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;font-size:13px;font-weight:600;letter-spacing:0;color:var(--mv-text);border-bottom:.5px solid var(--mv-line)}
.mv-layers>header .mv-icon-btn{width:26px;height:26px;font-size:13px}
.mv-layer-list{flex:1 1 auto;min-height:0;overflow:auto;padding:4px 10px 12px;overscroll-behavior:contain;scrollbar-width:thin}
.mv-layer{display:flex;align-items:center;gap:2px;padding:5px 6px;border-radius:8px}
.mv-layer:hover{background:color-mix(in srgb,var(--mv-lift) 64%,transparent)}
.mv-layer .mv-warn{flex:none;color:#f0b84b;font-size:12px;line-height:1;cursor:help;padding:0 2px}
.mv-layer .name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;cursor:pointer}
.mv-layer.off .name{color:var(--mv-dim);text-decoration:none}
.mv-layer.has-shader{border-left:2px solid color-mix(in srgb,#3ddc97 70%,transparent);box-sizing:border-box}
.mv-layer.has-shader:hover{background:color-mix(in srgb,#3ddc97 8%,transparent)}
.mv-layer{position:relative}
.mv-layer .mv-shader-edit{color:#3ddc97}
.mv-layer .mv-shader-edit.on{color:#3ddc97}
.mv-layer .mv-shader-edit:disabled{opacity:.34;cursor:default;color:var(--mv-dim)}
.mv-layer .mv-shader-edit:disabled:hover{background:transparent;color:var(--mv-dim)}
.mv-row-more.on{background:color-mix(in srgb,var(--mv-accent) 26%,transparent);color:var(--mv-text)}
.mv-row-menu{position:absolute;top:calc(100% + 4px);right:4px;z-index:31;min-width:192px;padding:5px;border-radius:10px;display:flex;flex-direction:column;gap:1px;box-shadow:var(--mv-shadow);max-height:min(420px,60vh);overflow:auto;overscroll-behavior:contain}
.mv-row-menu{background:var(--mv-glass-strong)}
.mv-row-menu.up{top:auto;bottom:calc(100% + 4px)}
.mv-row-menu .mv-sep{width:auto;height:.5px;margin:4px 6px;background:var(--mv-line)}
.mv-layer .mv-shader-edit:hover{background:color-mix(in srgb,#3ddc97 18%,transparent);color:#7ff0c4}
.mv-icon-btn{appearance:none;border:0;background:transparent;color:var(--mv-dim);width:26px;height:26px;border-radius:7px;cursor:pointer;font:inherit;font-size:14px;line-height:1;display:inline-flex;align-items:center;justify-content:center;flex:none}
.mv-layer{gap:3px;padding:5px 7px;align-items:center}
.mv-layer .mv-icon-btn{font-size:14px;color:color-mix(in srgb,var(--mv-text) 66%,transparent)}
.mv-layer .mv-icon-btn:hover{color:var(--mv-text)}
/* Layer panel v1.6: four groups (L1 terrain / L2 vector / L3 raster / L4 imagery)
   plus the 3D Tiles list. The imagery group folds because one source is normally in use. */
.mv-group{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:13px 4px 5px;margin-top:3px;border-top:.5px solid var(--mv-line)}
.mv-group-actions{display:inline-flex;align-items:center;gap:4px;flex:none}
.mv-add3d-menu .mv-cta{text-align:left;width:100%}
.mv-group:first-child{border-top:0;margin-top:0;padding-top:9px}
.mv-group-title{min-width:0;font-size:11.5px;line-height:1.4;font-weight:600;letter-spacing:0;color:var(--mv-text)}
.mv-layers .mv-layer{min-height:30px;box-sizing:border-box;padding:5px 8px}
/* v1.8 scene card: LayerGroup header + generic LayerRow shell.
   Every group uses the same chevron/title/count/actions rhythm so the eye scans
   one column of headers instead of six bespoke blocks. */
.mv-lgroup{display:flex;flex-direction:column;gap:1px}
.mv-lgroup>.mv-group{padding:11px 4px 5px;border-top:.5px solid color-mix(in srgb,var(--mv-line) 85%,transparent);margin-top:5px}
.mv-lgroup:first-child>.mv-group{border-top:0;margin-top:0;padding-top:4px}
.mv-lgroup-items,.mv-lgroup-body{display:flex;flex-direction:column;gap:1px}
/* One list row can own a nested feature list (imported layer, annotation); the
   wrapper keeps the row and its children in one column so the row's own flex
   line never swallows the features. */
.mv-lgroup-item{display:flex;flex-direction:column;gap:1px;min-width:0}
.mv-lgroup-item>.mv-layer{width:100%;box-sizing:border-box}
.mv-overlay-feature-act{width:22px;height:22px;font-size:12px;opacity:0}
.mv-overlay-feature:hover .mv-overlay-feature-act,.mv-overlay-feature-act:focus-visible{opacity:1}
@media(pointer:coarse){.mv-overlay-feature-act{opacity:1}}
.mv-icon-btn:disabled{opacity:.4;cursor:default}
.mv-btn:disabled{opacity:.45;cursor:default}
.mv-group-toggle{appearance:none;border:0;background:transparent;color:inherit;font:inherit;display:inline-flex;align-items:center;gap:5px;min-width:0;padding:2px 5px 2px 3px;border-radius:6px;cursor:pointer}
.mv-group-toggle:hover{background:color-mix(in srgb,var(--mv-lift) 70%,transparent)}
.mv-group-toggle:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-group-chevron{flex:none;display:inline-block;font-size:10px;line-height:1;color:var(--mv-dim);transition:transform .12s ease;transform:rotate(0)}
.mv-group-chevron.open{transform:rotate(90deg)}
.mv-group-count{flex:none;font-size:11px;color:var(--mv-dim);font-variant-numeric:tabular-nums}
.mv-lgroup-hint{margin:0 0 3px 14px}
.mv-layers .mv-group-actions .mv-cta{padding:2px 8px;font-size:10.5px;line-height:1.6}
.mv-layers .mv-group-actions .mv-icon-btn{width:22px;height:22px;font-size:12px}
.mv-layer .name{display:flex;flex-direction:column;align-items:flex-start;gap:1px;cursor:pointer}
.mv-layer .mv-row-name{display:inline-block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:top}
.mv-layer .mv-row-meta{display:block;font-size:10px;line-height:1.35;color:var(--mv-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.mv-layer.off .mv-row-name{text-decoration:line-through}
.mv-layer.off .name{text-decoration:none}
.mv-layer.selected{background:color-mix(in srgb,var(--mv-accent) 14%,transparent)}
.mv-layer.menu-open{background:color-mix(in srgb,var(--mv-lift) 70%,transparent)}
.mv-row-dot{flex:none;width:8px;height:8px;border-radius:50%;margin:0 3px 0 1px;box-shadow:0 0 0 1.5px color-mix(in srgb,#fff 70%,transparent)}
.mv-overlay-toggle{width:20px;height:20px;font-size:11px;color:var(--mv-dim)}
.mv-layer-dim-btn{width:24px;font-size:10px;font-weight:600;letter-spacing:.02em;color:var(--mv-dim)}
.mv-layer-dim-btn.on{color:var(--mv-text);background:color-mix(in srgb,var(--mv-accent) 18%,transparent)}
.mv-none.mv-imagery-hint{font-size:10.5px;line-height:1.5;padding-top:2px}
.mv-terrain-error{display:flex;align-items:center;gap:6px;color:var(--mv-danger)}
/* AddLayerDialog: "what kind of data is this?" first, then one form. */
.mv-add-layer{width:min(520px,calc(100vw - 32px));max-height:min(78vh,720px);display:flex;flex-direction:column}
.mv-add-layer>header{display:flex;align-items:center;gap:8px}
.mv-add-layer>header>b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-add-layer>.body{overflow:auto;display:flex;flex-direction:column;gap:9px;padding-top:2px}
.mv-add-kinds{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.mv-add-kind{appearance:none;display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:12px 11px;border-radius:11px;border:.5px solid var(--mv-line);background:color-mix(in srgb,var(--mv-lift) 40%,transparent);color:var(--mv-text);font:inherit;cursor:pointer;text-align:left}
.mv-add-kind:hover{border-color:color-mix(in srgb,var(--mv-accent) 42%,var(--mv-line));background:color-mix(in srgb,var(--mv-lift) 78%,transparent)}
.mv-add-kind:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-add-kind-icon{color:var(--mv-accent)}
.mv-add-kind b{font-size:12.5px;font-weight:600}
.mv-add-kind-hint{font-size:10.5px;line-height:1.45;color:var(--mv-dim)}
.mv-add-routes{display:flex;flex-direction:column;gap:6px}
.mv-add-route{appearance:none;display:flex;align-items:center;gap:9px;padding:10px 11px;border-radius:10px;border:.5px solid var(--mv-line);background:color-mix(in srgb,var(--mv-lift) 40%,transparent);color:var(--mv-text);font:inherit;cursor:pointer;text-align:left}
.mv-add-route:hover{border-color:color-mix(in srgb,var(--mv-accent) 42%,var(--mv-line))}
.mv-add-route:disabled{opacity:.5;cursor:default}
.mv-add-route>span{display:flex;flex-direction:column;gap:1px;min-width:0}
.mv-add-route b{font-size:12px;font-weight:600}
.mv-add-route em{font-style:normal;font-size:10.5px;color:var(--mv-dim)}
.mv-add-recents{display:flex;flex-direction:column;gap:1px}
.mv-add-recents .mv-menu-section{padding-left:2px}
.mv-add-recent{appearance:none;display:flex;align-items:center;gap:7px;padding:6px 8px;border:0;border-radius:7px;background:transparent;color:var(--mv-text);font:inherit;font-size:11.5px;cursor:pointer;text-align:left;min-width:0}
.mv-add-recent:hover{background:color-mix(in srgb,var(--mv-lift) 75%,transparent)}
.mv-add-recent .ellipsis{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-dialog-back{font-size:16px}
/* LayerProperties: identical 信息 / 外观 / 数据 tabs for every layer kind. */
.mv-props{width:min(460px,calc(100vw - 32px));max-height:min(70vh,620px);display:flex;flex-direction:column}
.mv-props>header{display:flex;align-items:center;gap:8px}
.mv-props>header>b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-prop-body{display:flex;flex-direction:column;gap:7px;padding:12px 14px;overflow:auto;min-height:0}
.mv-prop-row{display:flex;align-items:flex-start;gap:10px;font-size:11.5px;line-height:1.5}
.mv-prop-label{flex:none;width:64px;color:var(--mv-dim)}
.mv-prop-value{flex:1;min-width:0;overflow-wrap:anywhere}
.mv-field-hint{display:block;font-style:normal;font-size:10.5px;line-height:1.45;color:var(--mv-dim)}
.mv-note.mv-danger{color:var(--mv-danger)}

.mv-layers .mv-layer .name{font-size:12px;line-height:1.45;font-weight:400}
.mv-choice{appearance:none;width:100%;text-align:left;border:1px solid transparent;background:transparent;color:var(--mv-text);font:inherit;cursor:pointer}
.mv-choice .tick{color:var(--mv-accent);font-size:12px;font-weight:600;flex:none}
.mv-choice.on{background:color-mix(in srgb,var(--mv-accent) 10%,transparent);border-color:color-mix(in srgb,var(--mv-accent) 18%,transparent)}
.mv-choice.on .name{font-weight:600}
.mv-choice:focus-visible,.mv-layers .mv-cta:focus-visible,.mv-layers .mv-icon-btn:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-group .mv-cta{flex:none;font-size:11px;padding:5px 8px}
/* Collapsible card-within-card box for the long imagery basemap selector. */
.mv-imagery-hint{margin:2px 2px 0;padding:4px 6px 2px;font-size:10.5px;line-height:1.45;opacity:.88}
/* Foldable group header (unmistakable disclosure chevron + active basemap chip). */
.mv-group-chevron{flex:none;color:var(--mv-accent);font-size:12px;line-height:1;transform:rotate(0deg);transition:transform 160ms cubic-bezier(0.16,1,0.3,1)}
.mv-group-chevron.open{transform:rotate(90deg)}
.mv-group-toggle:focus-visible{outline:2px solid var(--mv-accent);outline-offset:2px;border-radius:6px}
.mv-opacity{width:64px;flex:none;accent-color:var(--mv-accent)}
.mv-overlay-row{gap:2px}
.mv-none{padding:6px 8px 8px;font-size:11px;line-height:1.5;color:var(--mv-dim)}
.mv-terrain-error{display:flex;align-items:flex-start;gap:6px;margin:2px 6px 6px;padding:7px 9px;border-radius:8px;background:color-mix(in srgb,#f0b84b 14%,transparent);border:.5px solid color-mix(in srgb,#f0b84b 38%,transparent);color:color-mix(in srgb,#f0b84b 65%,var(--mv-text))}
.mv-terrain-error span{flex:1;min-width:0}
.mv-terrain-error .mv-icon-btn{width:22px;height:22px;font-size:13px;flex:none}
.mv-overlay-form{border:.5px solid var(--mv-line);border-radius:8px;padding:8px;margin:2px 4px 6px;display:flex;flex-direction:column;gap:6px;background:color-mix(in srgb,var(--mv-lift) 40%,transparent)}
.mv-overlay-form .mv-field{display:flex;flex-direction:column;gap:3px}
.mv-overlay-form .mv-field label{font-size:10px;color:var(--mv-dim)}
.mv-overlay-form input,.mv-overlay-form select{background:var(--mv-input);border:.5px solid var(--mv-line);color:var(--mv-text);border-radius:6px;padding:5px 7px;font:inherit;font-size:11px;min-width:0}
.mv-icon-btn:hover{background:color-mix(in srgb,var(--mv-lift) 82%,transparent);color:var(--mv-text)}
.mv-icon-btn.on{color:var(--mv-accent)}
.mv-hud{position:absolute;left:10px;bottom:10px;z-index:9;padding:8px 11px;border-radius:11px;display:flex;flex-direction:column;gap:3px;font-size:11px;color:var(--mv-dim);max-width:min(640px,calc(100% - 20px));white-space:nowrap;pointer-events:none}
.mv-hud .row{display:flex;gap:10px;flex-wrap:nowrap;align-items:baseline;min-width:0;overflow:hidden}
.mv-hud .row>span{flex:none;white-space:nowrap}
.mv-hud b{color:var(--mv-text);font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.mv-pick{position:absolute;right:10px;bottom:10px;width:322px;max-height:44%;display:flex;flex-direction:column;z-index:13;border-radius:12px;overflow:hidden}
.mv-pick>header{display:flex;align-items:center;justify-content:space-between;padding:8px 10px;font-size:11px;color:var(--mv-dim);border-bottom:.5px solid var(--mv-line)}
.mv-pick table{width:100%;border-collapse:collapse;font-size:11px;overflow:auto;display:block}
.mv-pick td{padding:3px 9px;vertical-align:top;border-top:.5px solid var(--mv-line);word-break:break-all}
.mv-pick td:first-child{color:var(--mv-dim);width:38%}
.mv-measure{position:absolute;left:0;right:0;margin:0 auto;width:max-content;bottom:16px;z-index:11;padding:7px 14px;border-radius:999px;font-size:12px;font-weight:500;line-height:1.35;color:var(--mv-text);white-space:nowrap;pointer-events:none;display:flex;align-items:center;gap:10px;font-variant-numeric:tabular-nums;background:color-mix(in srgb,var(--mv-glass-strong) 94%,transparent);border:.5px solid color-mix(in srgb,var(--mv-line) 80%,transparent);box-shadow:0 6px 18px rgba(0,0,0,.22);backdrop-filter:none;-webkit-backdrop-filter:none}
.mv-measure-end{pointer-events:auto;appearance:none;border:.5px solid var(--mv-line);background:var(--mv-lift);color:var(--mv-text);font:inherit;font-size:11px;padding:3px 10px;border-radius:999px;cursor:pointer}
.mv-measure-end:hover{border-color:var(--mv-accent);background:color-mix(in srgb,var(--mv-accent) 20%,transparent)}
.mv-measure-end.danger{border-color:color-mix(in srgb,var(--mv-danger) 42%,var(--mv-line));color:var(--mv-danger)}
.mv-measure-end.danger:hover{border-color:var(--mv-danger);background:color-mix(in srgb,var(--mv-danger) 18%,transparent)}
.mv-measure-actions{display:inline-flex;align-items:center;gap:5px;pointer-events:auto}
.mv-analysis-actions{display:flex;gap:6px;border-top:.5px solid var(--mv-line);padding-top:7px;margin-top:3px}
.mv-analysis-actions .mv-cta{flex:1;padding:6px 8px;font-size:11px}
.mv-toast{position:absolute;left:0;right:0;margin:0 auto;width:max-content;bottom:64px;z-index:var(--mv-z-toast);background:var(--mv-glass-strong);border:.5px solid var(--mv-line);color:var(--mv-text);padding:8px 14px;border-radius:9px;font-size:12px;max-width:72%;word-break:break-all;box-shadow:var(--mv-shadow)}
.mv-overlay{position:absolute;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--mv-overlay);pointer-events:none}
.mv-overlay.dim{background:var(--mv-scrim)}
.mv-empty{position:relative;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;max-width:470px;pointer-events:auto;padding:24px 28px;border-radius:16px;background:var(--mv-glass-strong);border:.5px solid var(--mv-line);box-shadow:0 24px 64px var(--mv-shadow)}
.mv-empty .mv-empty-close{position:absolute;top:8px;right:8px;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:none;border-radius:7px;background:transparent;color:var(--mv-dim);font-size:14px;line-height:1;cursor:pointer;transition:background .12s,color .12s}
.mv-empty .mv-empty-close:hover{background:color-mix(in srgb,var(--mv-lift) 80%,transparent);color:var(--mv-text)}
.mv-empty .mv-empty-close:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-empty h2{margin:0;font-size:17px;font-weight:600;letter-spacing:.01em;color:var(--mv-text)}
.mv-empty p{margin:0;color:var(--mv-dim);font-size:12px;line-height:1.75}
.mv-empty .buttons{display:flex;gap:8px;margin-top:2px}
.mv-cta{appearance:none;border:.5px solid var(--mv-line);background:var(--mv-lift);color:var(--mv-text);font:inherit;font-size:12px;padding:8px 16px;border-radius:9px;cursor:pointer;transition:background .15s ease,border-color .15s ease}
.mv-cta.primary{background:color-mix(in srgb,var(--mv-accent) 20%,transparent);border-color:color-mix(in srgb,var(--mv-accent) 45%,transparent)}
.mv-cta:hover{border-color:var(--mv-accent);background:color-mix(in srgb,var(--mv-accent) 26%,transparent)}
.mv-cta:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-cta:disabled{opacity:.45;cursor:not-allowed}
.mv-spinner{width:24px;height:24px;border-radius:50%;border:2px solid rgba(120,160,255,.22);border-top-color:var(--mv-accent);animation:mv-spin .9s linear infinite}
@keyframes mv-spin{to{transform:rotate(360deg)}}
.mv-overlay.dim:has(>.mv-empty>.mv-spinner){background:color-mix(in srgb,var(--mv-scrim) 42%,transparent)}
.mv-overlay.dim>.mv-empty:has(>.mv-spinner){box-sizing:border-box;width:min(290px,100%);padding:30px 24px 26px;gap:22px;border-radius:22px;background:color-mix(in srgb,var(--mv-glass-strong) 94%,transparent);border-color:color-mix(in srgb,#8bb6dc 20%,transparent);box-shadow:0 12px 40px rgba(62,103,143,.1);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
.mv-overlay.dim>.mv-empty:has(>.mv-spinner) p{font-family:"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;font-size:12px;font-weight:500;line-height:1.6;letter-spacing:.02em;color:var(--mv-dim)}
.mv-overlay.dim>.mv-empty>.mv-spinner{position:relative;box-sizing:border-box;flex:0 0 80px;width:80px!important;height:80px!important;min-width:80px;min-height:80px;max-width:80px;max-height:80px;aspect-ratio:1;overflow:hidden;isolation:isolate;border:0;border-radius:50%!important;corner-shape:round!important;clip-path:circle(50%);background:#e2f2fd;box-shadow:none;animation:none}
.mv-overlay.dim>.mv-empty>.mv-spinner::before,.mv-overlay.dim>.mv-empty>.mv-spinner::after{content:none}
.mv-loading-globe{display:block;width:80px!important;height:80px!important;border:0;border-radius:50%!important;corner-shape:round!important;clip-path:circle(50%)}
.mv-modal{position:absolute;inset:0;z-index:35;display:flex;align-items:center;justify-content:center;background:var(--mv-scrim);padding:20px}
.mv-dialog{width:min(740px,94%);max-height:86%;display:flex;flex-direction:column;border-radius:14px;overflow:hidden;background:var(--mv-glass-strong);border:.5px solid var(--mv-line);box-shadow:0 24px 64px var(--mv-shadow)}
.mv-dialog>header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;border-bottom:.5px solid var(--mv-line);font-size:13px;font-weight:600}
.mv-tabs{display:flex;gap:4px;padding:8px 12px 0;border-bottom:.5px solid var(--mv-line)}
.mv-tab{appearance:none;border:0;background:transparent;color:var(--mv-dim);font:inherit;font-size:12px;padding:8px 12px;border-radius:8px 8px 0 0;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}
.mv-tab:hover{color:var(--mv-text)}
.mv-tab.on{color:var(--mv-text);border-bottom-color:var(--mv-accent)}
.mv-tab:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-dialog .body{padding:12px 14px;overflow:auto;display:flex;flex-direction:column;gap:8px}
.mv-note{margin:0 0 2px;color:var(--mv-dim);font-size:11px;line-height:1.65}
.mv-src{display:flex;align-items:center;gap:8px;padding:8px 10px;border:.5px solid var(--mv-line);border-radius:9px;background:color-mix(in srgb,var(--mv-bg) 55%,transparent)}
.mv-src .meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.mv-src .meta b{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-src .meta span{font-size:10.5px;color:var(--mv-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-src .badge{font-size:10px;padding:1px 6px;border-radius:999px;border:.5px solid var(--mv-line);color:var(--mv-dim);flex:none}
.mv-form{border:.5px solid var(--mv-line);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px;background:color-mix(in srgb,var(--mv-bg) 42%,transparent)}
.mv-form .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.mv-field{display:flex;flex-direction:column;gap:3px;min-width:0}
.mv-field label{font-size:10.5px;color:var(--mv-dim)}
.mv-field input,.mv-field select{background:var(--mv-input);border:.5px solid var(--mv-line);color:var(--mv-text);border-radius:6px;padding:6px 8px;font:inherit;font-size:12px;outline:none;min-width:0}
.mv-field input:focus,.mv-field select:focus{border-color:var(--mv-accent)}
.mv-field.check{flex-direction:row;align-items:center;gap:7px}
.mv-field.check label{font-size:12px;color:var(--mv-text);cursor:pointer}
.mv-field.check input{appearance:auto;width:13px;height:13px;padding:0;margin:0}
.mv-dialog .footer{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-top:.5px solid var(--mv-line)}
.mv-dialog .footer .right{display:flex;gap:8px}

.mv-seg{display:flex;gap:2px;padding:3px;border:.5px solid var(--mv-line);border-radius:9px;background:var(--mv-input)}
.mv-seg button{appearance:none;border:0;background:transparent;color:var(--mv-dim);font:inherit;font-size:11.5px;padding:6px 12px;border-radius:6px;cursor:pointer;flex:1}
.mv-seg button.on{background:color-mix(in srgb,var(--mv-accent) 22%,transparent);color:var(--mv-text)}
.mv-seg button:focus-visible,.mv-icon-btn:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
/* Docked inside the session right sidebar: fill the tab body, tighten chrome. */
/* The host already draws the tab strip right above this body, so the floating
   toolbar keeps a visible gap instead of hugging it; the layer card follows the
   same offset so the two never collide when the action row wraps. */
.mv-root.mv-docked{container-type:inline-size;margin-top:9px;--mv-console-top:16px;--mv-console-right:16px;--mv-console-gap:3px}
.mv-root.mv-docked .mv-chrome{max-height:calc(100% - 32px)}
.mv-root.mv-docked .mv-actions{gap:0;padding:3px 3px 3px 5px;max-width:100%;min-width:0;row-gap:2px}
.mv-root.mv-docked .mv-shader{top:96px;left:20px;width:min(320px,calc(100% - 40px));max-height:calc(100% - 250px)}
.mv-root.mv-docked .mv-dialog{width:min(680px,96%)}
/* Narrow docked panes: shrink labels, then separators, before the action row
   is allowed to wrap; the dock follows the wrapped height through flex flow. */
@container (max-width: 760px){
  .mv-root.mv-docked .mv-actions .mv-btn{padding:6px 8px}
  .mv-root.mv-docked .mv-actions .mv-sep{margin:0 1px}
  .mv-root.mv-docked .mv-actions .mv-btn.icon{padding:7px 6px}
}
@container (max-width: 620px){
  .mv-root.mv-docked .mv-actions .mv-btn-label{display:none}
  .mv-root.mv-docked .mv-actions .mv-btn{padding:7px 8px}
}
@container (max-width: 540px){
  .mv-root.mv-docked .mv-actions{justify-content:flex-end}
}
/* 320px-wide docks: drop the separators and extra padding so the action row
   wraps cleanly instead of overflowing the pane. */
@container (max-width: 420px){
  .mv-root.mv-docked{--mv-console-top:12px;--mv-console-right:12px;--mv-console-gap:2px}
  .mv-root.mv-docked .mv-chrome{max-height:calc(100% - 24px)}
  .mv-root.mv-docked .mv-actions .mv-btn{padding:6px 7px}
  .mv-root.mv-docked .mv-actions .mv-sep{display:none}
  .mv-root.mv-docked .mv-actions .mv-btn.icon{padding:7px 6px}
  .mv-root.mv-docked .mv-layers{top:92px;right:12px;width:min(284px,calc(100% - 24px))}
  .mv-root.mv-docked .mv-right{width:min(300px,calc(100% - 24px))}
  .mv-root.mv-docked .mv-right .mv-layers{position:static;top:auto;right:auto;width:100%;max-height:none}
  .mv-root.mv-docked .mv-right .mv-analysis{max-width:100%}
  .mv-root.mv-docked .mv-tools{max-height:min(48%,360px)}
  .mv-root.mv-docked .mv-shader{top:92px;left:12px;width:min(320px,calc(100% - 24px));max-height:calc(100% - 236px)}
}
/* Snapshot mode: the picture is meant to be clean, so every overlay is hidden. */
.mv-about{display:flex;flex-direction:column;gap:12px;padding:2px 0;font-size:12px}
.mv-about .intro{margin:0;color:var(--mv-dim);line-height:1.75}
.mv-about .row{display:flex;gap:12px;align-items:baseline}
.mv-about .row .key{width:76px;flex:none;color:var(--mv-dim);font-size:11px}
.mv-about a{color:var(--mv-accent);text-decoration:none;word-break:break-all}
.mv-about a:hover{text-decoration:underline}
.mv-about .team{display:flex;flex-direction:column;gap:1px}
.mv-about .team small{color:var(--mv-dim);font-size:10.5px}
.mv-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px;border:.5px solid var(--mv-line);border-radius:9px;background:color-mix(in srgb,var(--mv-bg) 55%,transparent)}
.mv-toggle .text{display:flex;flex-direction:column;gap:2px;min-width:0}
.mv-toggle .text b{font-size:12px;font-weight:600}
.mv-toggle .text span{color:var(--mv-dim);font-size:10.5px;line-height:1.5}
.mv-toggle input{appearance:auto;width:15px;height:15px;flex:none;margin:0;cursor:pointer}
/* Local path authorisation dialog: narrower than the settings dialog, with
   labelled path rows so the user sees exactly which folder is granted. */
.mv-access{width:min(560px,94%)}
.mv-access-path{display:flex;flex-direction:column;gap:6px;border:.5px solid var(--mv-line);border-radius:9px;padding:9px 11px;background:color-mix(in srgb,var(--mv-bg) 42%,transparent)}
.mv-access-path .row{display:flex;gap:10px;align-items:baseline;min-width:0}
.mv-access-path .key{flex:none;width:54px;font-size:10.5px;color:var(--mv-dim)}
.mv-access-path code{flex:1;min-width:0;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;line-height:1.55;color:var(--mv-text);word-break:break-all;user-select:text}
.mv-access .mv-note b{color:var(--mv-text);font-weight:600}
.mv-access .footer .right{margin-left:auto}
.mv-health{width:min(680px,94%)}
.mv-health-loading{display:flex;flex-direction:column;align-items:center;gap:12px;padding:18px 0}
.mv-health-rows{display:flex;flex-direction:column;gap:5px}
.mv-health-rows .row{display:flex;gap:10px;font-size:12px;line-height:1.5}
.mv-health-rows .key{width:112px;flex:none;color:var(--mv-dim);font-size:11px}
.mv-health-rows .value{min-width:0;word-break:break-all}
.mv-health-section{display:flex;flex-direction:column;gap:6px;border-top:.5px solid var(--mv-line);padding-top:8px}
.mv-health-section>b{font-size:12px}
.mv-health-runtime{font-size:11.5px;color:var(--mv-dim);line-height:1.6}
.mv-health .issues{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px;max-height:220px;overflow:auto}
.mv-health .issues li{display:flex;gap:8px;align-items:baseline;font-size:11.5px;line-height:1.55}
.mv-health .issues .badge{flex:none;font-size:10px;padding:1px 6px;border-radius:999px;border:.5px solid var(--mv-line);color:var(--mv-dim)}
.mv-health .issues .lvl-error .badge{color:#ff8b8b;border-color:rgba(255,139,139,.45)}
.mv-health .issues .lvl-warn .badge{color:#ffc46b;border-color:rgba(255,196,107,.45)}
.mv-health .issues code{flex:none;color:var(--mv-accent);font-size:10.5px}
.mv-health .issues .msg{color:var(--mv-dim);word-break:break-word}
.mv-health-path{display:flex;align-items:center;gap:8px;border-top:.5px solid var(--mv-line);padding-top:8px;font-size:11px}
.mv-health-path .key{flex:none;color:var(--mv-dim)}
.mv-health-path code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mv-text);direction:rtl;text-align:left}
/* Narrow panes: keep the primary cursor/elevation readout on one line and drop
   secondary telemetry instead of letting every glyph wrap into a vertical column. */
@container (max-width: 560px){
  .mv-root.mv-docked .mv-hud .mv-hud-camera,.mv-root.mv-docked .mv-hud .mv-hud-heading{display:none}
  .mv-root.mv-docked .mv-hud .mv-hud-layer{display:none}
}
@container (max-width: 420px){
  .mv-root.mv-docked .mv-hud{padding:6px 9px;font-size:10.5px;gap:2px}
  .mv-root.mv-docked .mv-hud .mv-hud-fps{display:none}
}
@media (max-width: 760px){
  .mv-hud .mv-hud-camera,.mv-hud .mv-hud-heading,.mv-hud .mv-hud-layer{display:none}
}
@media (max-width: 480px){
  .mv-hud{padding:6px 9px;font-size:10.5px;gap:2px}
  .mv-hud .mv-hud-fps{display:none}
}
/* v1.7 P0 — the scene as an instrument: a restrained vignette instead of more
   chrome, a selection card with corner brackets, and the tour story bar. */
.mv-root::after{content:"";position:absolute;inset:0;z-index:3;pointer-events:none;background:radial-gradient(115% 115% at 50% 46%,rgba(3,7,13,0) 56%,rgba(3,7,13,.26) 100%)}
.mv-root[data-mv-scheme="light"]::after{background:radial-gradient(115% 115% at 50% 46%,rgba(24,34,50,0) 58%,rgba(24,34,50,.10) 100%)}
.mv-sel-anchor{position:absolute;left:0;top:0;width:0;height:0;z-index:8;pointer-events:none}
.mv-sel-anchor .c{position:absolute;width:11px;height:11px;border:1.5px solid #7dd3fc;filter:drop-shadow(0 1px 3px rgba(0,0,0,.45))}
.mv-sel-anchor .c.tl{left:-26px;top:-26px;border-right:0;border-bottom:0}
.mv-sel-anchor .c.tr{left:15px;top:-26px;border-left:0;border-bottom:0}
.mv-sel-anchor .c.bl{left:-26px;top:15px;border-right:0;border-top:0}
.mv-sel-anchor .c.br{left:15px;top:15px;border-left:0;border-top:0}
.mv-sel-anchor .leader{position:absolute;left:0;top:14px;width:1px;height:52px;background:linear-gradient(180deg,rgba(125,211,252,.9),rgba(125,211,252,.02))}
.mv-sel-anchor .chip{position:absolute;left:8px;top:38px;padding:2px 6px;border-radius:5px;background:rgba(6,12,20,.78);color:#d8ecff;font:inherit;font-size:10.5px;font-variant-numeric:tabular-nums;white-space:nowrap;border:.5px solid rgba(125,211,252,.35)}
.mv-select{position:absolute;box-sizing:border-box;left:0;right:0;margin:0 auto;bottom:18px;z-index:12;width:min(360px,calc(100% - 24px));max-height:calc(100% - 132px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:9px;animation:mv-fade .16s cubic-bezier(.16,1,.3,1)}
.mv-scene-details{position:absolute;top:64px;right:12px;z-index:30;width:min(360px,calc(100% - 24px));max-height:calc(100% - 130px);overflow:auto;border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;animation:mv-fade .16s ease-out}
.mv-scene-details>header{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;font-weight:600;color:var(--mv-text)}
.mv-sd-section{display:flex;flex-direction:column;gap:4px;border-top:.5px solid var(--mv-line);padding-top:7px}
.mv-sd-section:first-of-type{border-top:0;padding-top:0}
.mv-sd-title{font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--mv-dim)}
.mv-sd-row{display:flex;align-items:baseline;gap:8px;font-size:11.5px}
.mv-sd-row span{color:var(--mv-dim);flex:none}
.mv-sd-row b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-sd-layer{display:flex;flex-direction:column;gap:2px;font-size:11.5px;padding:4px 0}
.mv-sd-layer b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-sd-layer span{color:var(--mv-dim);font-size:10.5px;font-variant-numeric:tabular-nums}
.mv-sd-empty{font-size:11px;color:var(--mv-dim)}
.mv-sd-warn{font-size:10.5px;line-height:1.45;color:#f0b84b;margin:0}
.mv-select header{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--mv-dim);font-size:10.5px;letter-spacing:.04em;text-transform:uppercase}
.mv-select h3{margin:0;font-size:15px;font-weight:600;line-height:1.4;color:var(--mv-text);overflow-wrap:anywhere}
.mv-select p{margin:0}
.mv-select .layer{font-size:11px;color:var(--mv-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-select .facts{display:flex;flex-direction:column;gap:4px;border-top:.5px solid var(--mv-line);border-bottom:.5px solid var(--mv-line);padding:7px 0}
.mv-select .fact{display:flex;align-items:baseline;gap:6px;font-size:11.5px}
.mv-select .fact .key{color:var(--mv-dim);flex:none}
.mv-select .fact b{font-weight:600;font-variant-numeric:tabular-nums}
.mv-select .fact em{flex:1;min-width:0;text-align:right;font-style:normal;font-size:10.5px;color:var(--mv-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mv-select .fact .mv-sel-conf{margin-left:auto;flex:none;font-size:9.5px;line-height:1;padding:2px 5px;border-radius:5px;border:1px solid color-mix(in srgb,currentColor 45%,transparent);background:color-mix(in srgb,currentColor 12%,transparent);white-space:nowrap}
.mv-select .props{display:flex;flex-direction:column;gap:3px;border-bottom:.5px solid var(--mv-line);padding:6px 0;min-height:0;max-height:220px;overflow:auto;scrollbar-width:thin}
.mv-select .props-title{font-size:10px;letter-spacing:.04em;text-transform:uppercase;color:var(--mv-dim)}
.mv-select .coords{display:flex;align-items:center;gap:6px;margin:0 0 8px;font-size:11px;color:var(--mv-dim)}
.mv-select .coords code{flex:1;font-size:11px;font-variant-numeric:tabular-nums;color:var(--mv-text)}
.mv-select .props-more{margin:4px 0 0;font-size:10px;color:var(--mv-dim)}
.mv-sel-meta{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 7px}
.mv-sel-meta-chip{padding:2px 6px;border-radius:6px;font-size:10.5px;line-height:1.3;color:var(--mv-dim);background:color-mix(in srgb,var(--mv-lift) 72%,transparent);border:.5px solid var(--mv-line);white-space:nowrap}
.mv-sel-props-toggle{appearance:none;margin-top:4px;padding:3px 6px;border-radius:6px;border:.5px solid var(--mv-line);background:color-mix(in srgb,var(--mv-lift) 55%,transparent);color:var(--mv-accent);font:inherit;font-size:10.5px;font-weight:500;cursor:pointer;align-self:flex-start}
.mv-sel-props-toggle:hover{background:color-mix(in srgb,var(--mv-accent) 12%,transparent)}
.mv-sel-props-toggle:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-select .prop{display:flex;align-items:baseline;gap:8px;font-size:11px;min-width:0}
.mv-select .prop span{flex:none;max-width:42%;color:var(--mv-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-select .prop b{flex:1;min-width:0;text-align:right;font-weight:600;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-sel-conf.high{color:#4ade80}
.mv-sel-conf.medium{color:#f0b84b}
.mv-sel-conf.low{color:#ff8b8b}
.mv-select .sampling{font-size:10px;color:var(--mv-dim);line-height:1.45}
.mv-select .footnote{margin:0;font-size:9.5px;line-height:1.45;color:color-mix(in srgb,var(--mv-dim) 78%,transparent)}
.mv-select .actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}
.mv-select .actions .mv-cta{flex:1;padding:6px 8px;font-size:11.5px;white-space:nowrap}
.mv-select .actions .mv-cta:disabled{opacity:.5;cursor:default}
.mv-select-loading{flex-direction:row;align-items:center;gap:9px;font-size:11.5px;color:var(--mv-dim)}
.mv-select-loading .mv-spinner{width:14px;height:14px;border-width:2px}
.mv-select-error{font-size:11.5px;line-height:1.5;color:color-mix(in srgb,#ff8b8b 78%,var(--mv-text));border-left:2px solid #ff8b8b;padding-left:8px}
.mv-sel-hint{position:absolute;left:0;right:0;margin:0 auto;width:max-content;top:62px;z-index:11;padding:6px 12px;border-radius:999px;font-size:11px;color:var(--mv-dim);pointer-events:none;white-space:nowrap;max-width:calc(100% - 24px);overflow:hidden;text-overflow:ellipsis}
.mv-tour{position:absolute;left:0;right:0;margin:0 auto;bottom:18px;z-index:12;width:min(560px,calc(100% - 20px));border-radius:12px;padding:9px 12px 10px;display:flex;flex-direction:column;gap:6px;animation:mv-fade .2s cubic-bezier(.16,1,.3,1)}
.mv-tour-head{display:flex;align-items:center;gap:8px}
.mv-tour-head b{font-size:11px;font-weight:600;letter-spacing:.03em;color:var(--mv-dim);text-transform:uppercase}
.mv-tour-stop-name{font-size:11.5px;font-weight:600;color:var(--mv-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.mv-tour-progress{margin-left:auto;font-size:10.5px;color:var(--mv-dim);font-variant-numeric:tabular-nums}
.mv-tour-body{display:flex;align-items:center;gap:10px;min-width:0}
.mv-tour-thumb{width:64px;height:40px;border-radius:7px;object-fit:cover;flex:none;border:.5px solid var(--mv-line)}
.mv-tour-caption{margin:0;font-size:13px;line-height:1.5;color:var(--mv-text);flex:1;min-width:0}
.mv-tour-actions{display:flex;align-items:center;gap:6px}
.mv-tour-actions .mv-cta{flex:1;padding:6px 10px;font-size:11.5px}
.mv-tour-hint{margin:0;font-size:10px;color:var(--mv-dim)}
@keyframes mv-fade{from{opacity:0}to{opacity:1}}
.mv-group-actions{display:flex;gap:6px;flex:none}
.mv-bm-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 8px;border-radius:8px;background:color-mix(in srgb,var(--mv-lift) 48%,transparent);border:.5px solid var(--mv-line);font-size:10.5px;color:var(--mv-dim)}
.mv-bm-bar-text{font-variant-numeric:tabular-nums}
.mv-bm-bar-btn{appearance:none;border:.5px solid var(--mv-line);background:var(--mv-input);color:var(--mv-text);border-radius:6px;padding:2px 7px;font:inherit;font-size:10px;cursor:pointer}
.mv-bm-bar-btn:hover{border-color:var(--mv-accent);color:var(--mv-accent)}
.mv-bm-list{display:flex;flex-direction:column;gap:8px;min-width:0}
.mv-bookmark{display:flex;flex-direction:column;gap:6px;padding:7px;border-radius:10px;border:.5px solid var(--mv-line);background:color-mix(in srgb,var(--mv-lift) 38%,transparent);transition:border-color 140ms ease,background-color 140ms ease}
.mv-bookmark:hover{border-color:color-mix(in srgb,var(--mv-accent) 32%,var(--mv-line))}
.mv-bookmark.active{border-color:color-mix(in srgb,var(--mv-accent) 55%,var(--mv-line));background:color-mix(in srgb,var(--mv-accent) 9%,transparent)}
.mv-bm-main{display:flex;align-items:stretch;gap:8px;min-width:0}
.mv-bm-thumb{position:relative;appearance:none;padding:0;width:82px;height:54px;border-radius:7px;overflow:hidden;border:.5px solid var(--mv-line);background:color-mix(in srgb,var(--mv-bg) 75%,var(--mv-accent) 10%);cursor:pointer;flex:none;display:flex;align-items:center;justify-content:center}
.mv-bm-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.mv-bm-thumb:hover{border-color:var(--mv-accent)}
.mv-bm-thumb-ph{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;color:var(--mv-dim);font-variant-numeric:tabular-nums;line-height:1.2}
.mv-bm-thumb-ph strong{font-size:11px;font-weight:600;color:var(--mv-text)}
.mv-bm-thumb-ph small{font-size:9.5px;opacity:.8}
.mv-bm-index{position:absolute;top:3px;left:3px;min-width:17px;height:17px;padding:0 4px;border-radius:5px;background:rgba(15,23,42,.78);color:#fff;font-size:10px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;font-variant-numeric:tabular-nums;box-shadow:0 1px 3px rgba(0,0,0,.35)}
.mv-bm-info{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:space-between;gap:2px}
.mv-bm-title-row{display:flex;align-items:center;gap:4px;min-width:0}
.mv-bm-title-row .mv-bookmark-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600;padding:1px 0}
.mv-bm-title-row .mv-bookmark-name:hover{color:var(--mv-accent)}
.mv-bm-rename{flex:1;min-width:0;background:var(--mv-input);border:.5px solid var(--mv-accent);color:var(--mv-text);border-radius:5px;padding:1px 6px;font:inherit;font-size:12px;font-weight:600;outline:none}
.mv-bm-ops{display:flex;align-items:center;gap:2px;flex:none}
.mv-bm-op{appearance:none;width:20px;height:20px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--mv-dim);font-size:11px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.mv-bm-op:hover:not(:disabled){background:color-mix(in srgb,var(--mv-accent) 14%,transparent);color:var(--mv-text)}
.mv-bm-op.danger:hover:not(:disabled){background:color-mix(in srgb,var(--mv-danger) 16%,transparent);color:var(--mv-danger)}
.mv-bm-op:disabled{opacity:.28;cursor:default}
.mv-bm-meta{font-size:10.5px;color:var(--mv-dim);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-bm-coords{font-size:10px;color:color-mix(in srgb,var(--mv-dim) 78%,transparent);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-caption{background:var(--mv-input);border:.5px solid var(--mv-line);color:var(--mv-text);border-radius:6px;padding:4px 7px;font:inherit;font-size:11px;margin:0;outline:none;min-width:0;width:100%;box-sizing:border-box}
.mv-caption:focus{border-color:var(--mv-accent)}
.mv-caption::placeholder{color:color-mix(in srgb,var(--mv-dim) 70%,transparent)}
.mv-tool-group{display:block;padding:8px 0 4px;border-top:.5px solid var(--mv-line);min-width:0}
.mv-tool-group:first-child{border-top:0;padding-top:4px}
.mv-tool-group>.mv-group-title{display:block;margin:0 0 5px;font-size:11px;line-height:1.4;color:var(--mv-dim);font-weight:600}
.mv-tool-group-body{display:flex;flex-direction:column;gap:5px;min-width:0}
.mv-tool-group-body>.mv-none,.mv-tool-group-body .mv-selection>.mv-none{margin:0;padding:1px 0 1px 8px;border-left:2px solid color-mix(in srgb,var(--mv-accent) 28%,var(--mv-line));font-size:11px;line-height:1.5;overflow-wrap:break-word}
.mv-tool-group-body>.mv-tool-grid{margin:3px 0 6px}
.mv-tool-group-body .mv-cta,.mv-selection-actions .mv-cta{box-sizing:border-box;min-height:0;font-size:11px;line-height:1.4}
.mv-tools .mv-cta{border:.5px solid var(--mv-line);border-radius:8px;box-shadow:none;word-break:normal}
.mv-tools .mv-cta[aria-pressed="true"]{border-color:var(--mv-accent);background:color-mix(in srgb,var(--mv-accent) 13%,var(--mv-glass));color:var(--mv-text);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--mv-accent) 22%,transparent)}
.mv-tool-group-body>.mv-cta{width:100%;white-space:normal;text-wrap:pretty;padding:5px 8px}
.mv-tool-group-body .mv-selection{margin:0;gap:5px;min-width:0}
.mv-selection-modes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
.mv-selection-modes .mv-cta{width:100%;padding:6px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mv-tools .mv-group-actions{display:flex;gap:6px}
.mv-tools .mv-sun{margin:0}
/* Toolbox v1.6: 2-column bento tile index; clicking a tile opens a pop-out ToolWindow. */
.mv-tool-index-wrap{display:flex;flex-direction:column;min-height:0;flex:1 1 auto;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.mv-tool-index{flex:none;align-content:start;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;padding:8px 10px 10px}
.mv-tool-group-title{grid-column:1/-1;padding:6px 2px 1px;color:var(--mv-dim);font-size:10.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;border-top:.5px solid var(--mv-line);margin-top:2px}
.mv-tool-group-title:first-child{border-top:0;margin-top:0;padding-top:0}
@container (max-width: 240px){.mv-tool-index{grid-template-columns:minmax(0,1fr)}}
.mv-tool-entry{position:relative;appearance:none;display:flex;align-items:center;gap:7px;width:100%;min-width:0;border:.5px solid var(--mv-line);border-radius:10px;background:color-mix(in srgb,var(--mv-lift) 46%,transparent);color:var(--mv-text);font:inherit;font-size:11.5px;font-weight:500;padding:7px 8px;cursor:pointer;text-align:left;transition:background-color 140ms ease,border-color 140ms ease}
.mv-tool-entry:hover{background:color-mix(in srgb,var(--mv-lift) 85%,transparent);border-color:color-mix(in srgb,var(--mv-accent) 28%,var(--mv-line))}
.mv-tool-entry.on{background:color-mix(in srgb,var(--mv-accent) 13%,transparent);border-color:color-mix(in srgb,var(--mv-accent) 36%,transparent)}
.mv-tool-entry:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-tool-entry-icon{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;background:color-mix(in srgb,var(--mv-dim) 12%,transparent);color:var(--mv-dim);flex:none}
.mv-tool-entry.on .mv-tool-entry-icon{background:color-mix(in srgb,var(--mv-accent) 18%,transparent);color:var(--mv-accent)}
.mv-tool-entry-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-tool-entry-dot{width:6px;height:6px;border-radius:999px;background:var(--mv-accent);flex:none;box-shadow:0 0 0 2px color-mix(in srgb,var(--mv-accent) 22%,transparent)}
.mv-toolwin{position:relative;width:100%;flex:0 1 auto;min-height:0;display:flex;flex-direction:column;border-radius:13px;overflow:hidden;border-top:2px solid color-mix(in srgb,var(--mv-accent) 55%,transparent)}
.mv-toolwin>header{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:8px 10px 8px 12px;border-bottom:.5px solid var(--mv-line);flex-shrink:0;font-size:12px;font-weight:600;color:var(--mv-text)}
.mv-toolwin.minimized>header{border-bottom:0}
.mv-toolwin-title{display:inline-flex;align-items:center;gap:7px;min-width:0}
.mv-toolwin-badge{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:6px;background:color-mix(in srgb,var(--mv-accent) 14%,transparent);color:var(--mv-accent);flex:none}
.mv-toolwin-title>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-toolwin-body{flex:1 1 auto;display:flex;flex-direction:column;gap:6px;padding:8px 12px 10px;overflow:auto;min-height:0;overscroll-behavior:contain;scrollbar-width:thin}
.mv-toolwin-body>p.mv-none:last-child{margin-top:auto;padding-top:8px}
.mv-toolwin-body>.mv-tool-grid{margin:0}
.mv-toolwin-body .mv-cta{border:.5px solid var(--mv-line);border-radius:8px;font-size:11px;line-height:1.4}
.mv-toolwin-body .mv-cta[aria-pressed="true"]{border-color:var(--mv-accent);background:color-mix(in srgb,var(--mv-accent) 13%,var(--mv-glass))}
.mv-toolwin-body .mv-group-title{margin-top:4px}
.mv-floating.moved{position:absolute;right:auto;bottom:auto;margin:0;box-shadow:0 18px 48px rgba(2,8,20,.32),0 2px 10px rgba(2,8,20,.14)}
.mv-floating.dragging{opacity:.96;box-shadow:0 24px 60px rgba(2,8,20,.42);transition:none!important;user-select:none;-webkit-user-select:none}
.mv-floating.dragging *{user-select:none!important;-webkit-user-select:none!important}
.mv-window-header{cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
.mv-floating.dragging .mv-window-header,.mv-floating.dragging .mv-drag-handle{cursor:grabbing}
.mv-window-header :is(.title,.mv-toolwin-title,.mv-tools-title,.mv-tabs){flex:1;min-width:0}
.mv-drag-handle{appearance:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:24px;padding:0;margin:0 2px 0 -4px;border:0;border-radius:6px;background:transparent;color:var(--mv-dim);font-size:12px;letter-spacing:-1px;line-height:1;cursor:grab;touch-action:none;flex:none;user-select:none;-webkit-user-select:none}
.mv-drag-handle:hover,.mv-drag-handle:focus-visible{color:var(--mv-accent);background:color-mix(in srgb,var(--mv-accent) 12%,transparent);outline:none}
.mv-drag-handle:focus-visible{outline:2px solid var(--mv-accent);outline-offset:1px}
.mv-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.mv-tools-hint{flex:none;font-size:10.5px;line-height:1.5;color:var(--mv-dim);margin:auto 0 0;padding:7px 12px 10px;border-top:.5px solid var(--mv-line);background:color-mix(in srgb,var(--mv-bg) 35%,transparent);text-wrap:pretty}
.mv-tools-count{flex:none;font-size:10px;font-weight:500;padding:1px 6px;border-radius:999px;background:color-mix(in srgb,var(--mv-accent) 14%,transparent);color:var(--mv-accent)}
.mv-profile-opts{display:flex;flex-direction:column;gap:4px;padding:6px 8px;border:.5px solid var(--mv-line);border-radius:8px;background:color-mix(in srgb,var(--mv-bg) 35%,transparent)}
.mv-profile-opt{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10.5px;color:var(--mv-dim)}
.mv-profile-opt span{flex:none}
.mv-profile-opt select{flex:1;min-width:0;max-width:170px;background:var(--mv-input);border:.5px solid var(--mv-line);color:var(--mv-text);border-radius:6px;padding:3px 6px;font:inherit;font-size:10.5px}
.mv-tool-effects-list{display:flex;flex-direction:column;gap:3px;padding:2px 0}
.mv-tool-effects-list .mv-layer{min-height:26px;padding:4px 6px;display:flex;align-items:center;justify-content:space-between;gap:6px}
.mv-root.mv-docked .mv-toolwin{max-height:none}
.mv-bookmark-name{appearance:none;background:transparent;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer;padding:4px 0}
.mv-root :is(button,input,select,textarea):focus-visible{outline:2px solid var(--mv-accent);outline-offset:2px}
.mv-data-panel{flex:1 1 auto;display:flex;flex-direction:column;min-height:0;overflow:auto;overscroll-behavior:contain}
.mv-select>*{flex-shrink:0}
.mv-select .layer,.mv-select .prop,.mv-select .fact{font-size:12px}
.mv-select .sampling,.mv-select .footnote,.mv-select .props-title,.mv-select .fact em{font-size:11px;line-height:1.5;color:var(--mv-dim)}
.mv-select .fact .mv-sel-conf{font-size:11px;line-height:1.2}
.mv-root .mv-sel-conf.high{color:light-dark(#167344,#76e0a4)}
.mv-root .mv-sel-conf.medium{color:light-dark(#8a5208,#f0be65)}
.mv-root .mv-sel-conf.low{color:light-dark(#b52b35,#ffadb4)}
.mv-swipe{position:absolute;inset:0;pointer-events:none;z-index:18;overflow:hidden}
.mv-swipe-line{position:absolute;background:var(--mv-accent,#38bdf8);box-shadow:0 0 8px rgba(0,0,0,.45)}
.mv-swipe.vert .mv-swipe-line{top:0;bottom:0;width:2px;transform:translateX(-1px)}
.mv-swipe.horiz .mv-swipe-line{left:0;right:0;height:2px;transform:translateY(-1px)}
.mv-swipe-handle{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:32px;height:32px;border-radius:999px;background:var(--mv-surface-hi,rgba(15,23,42,.92));border:1.5px solid var(--mv-accent,#38bdf8);color:var(--mv-fg,#f8fafc);display:flex;align-items:center;justify-content:center;font-size:13px;cursor:ew-resize;pointer-events:auto;user-select:none;box-shadow:0 2px 10px rgba(0,0,0,.4)}
.mv-swipe.horiz .mv-swipe-handle{cursor:ns-resize}
.mv-swipe-badge{position:absolute;padding:3px 8px;border-radius:999px;background:rgba(15,23,42,.82);color:#f8fafc;font-size:11px;white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis;border:.5px solid rgba(255,255,255,.18)}
.mv-swipe.vert .mv-swipe-badge.with{top:56px;right:10px}
.mv-swipe.vert .mv-swipe-badge.without{top:56px;left:10px}
.mv-swipe.horiz .mv-swipe-badge.with{left:16px;bottom:10px}
.mv-swipe.horiz .mv-swipe-badge.without{left:16px;top:10px}
.mv-swipe-bar{position:absolute;bottom:16px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:999px;pointer-events:auto;font-size:12px}
.mv-swipe-title{max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 4px}
${VECTOR_CSS}
${VISION_CSS}
${SELECTION_QUESTION_CSS}
${PARSE_CSS}
${RASTER_TIMELINE_CSS}
${COMPARE_CSS}
${LAYERS_CSS}
@container (max-width:480px){
  .mv-root.mv-docked{--mv-console-top:12px;--mv-console-right:12px;--mv-console-gap:2px}
  .mv-root.mv-docked .mv-chrome{left:12px;right:12px;width:auto;max-width:none;max-height:calc(100% - 24px)}
  .mv-root.mv-docked .mv-right{width:100%!important;max-width:none;max-height:calc(100% - 132px)}
  .mv-root.mv-docked .mv-shader{box-sizing:border-box;left:12px;right:12px;width:auto;max-height:calc(100% - 132px)}
  .mv-root.mv-docked .mv-tools{max-height:none}
  .mv-root .mv-select{left:12px;right:12px;width:auto;margin:0;bottom:16px;max-height:calc(100% - 132px)}
  .mv-root:has(.mv-shader) .mv-right,.mv-root:has(.mv-select) .mv-right,.mv-root:has(.mv-select) .mv-shader{visibility:hidden;pointer-events:none}
  .mv-root .mv-select .actions .mv-cta{flex:1 1 100px;min-height:36px}
}
@media(pointer:coarse){
  .mv-root .mv-icon-btn{width:44px;height:44px}
  .mv-root .mv-layer{flex-wrap:wrap}
  .mv-root .mv-cta,.mv-root .mv-layer-tab{min-height:44px}
}
@media(prefers-reduced-motion:reduce){.mv-root *,.mv-root *::before,.mv-root *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
.mv-ext-overlay{position:absolute;inset:0;z-index:8;pointer-events:none}
.mv-ext-overlay>*{pointer-events:auto}
.mv-ext-tool-group{flex:none;padding:10px 10px 10px;border-top:.5px solid var(--mv-line);margin:0}
.mv-ext-tool-group>.mv-group-title{margin:0 0 7px;padding:0 2px;color:var(--mv-dim);font-size:10.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
`
    /**
     * The panel's own stylesheet only exists inside an `mv-root`, but the tool
     * rows live in the chat, so they need their own (host-token based) sheet.
     */
    const TOOL_CSS = `
.mv-toolrow{display:flex;align-items:center;min-width:0;height:calc(24px + var(--dsh-content-font-delta,0px));color:var(--dsw-alias-label-tertiary,#8a8f98);font-size:var(--dsh-content-font-size-secondary,13px);line-height:calc(24px + var(--dsh-content-font-delta,0px))}
.mv-toolrow .glyph{display:inline-flex;flex:none;align-items:center;justify-content:center;width:calc(16px + var(--dsh-content-font-delta,0px));height:calc(16px + var(--dsh-content-font-delta,0px));margin-right:6px;color:inherit}
.mv-toolrow .glyph svg{width:calc(14px + var(--dsh-content-font-delta,0px));height:calc(14px + var(--dsh-content-font-delta,0px))}
.mv-toolrow .title{flex:none;color:inherit}
.mv-toolrow .sep{flex:none;width:2px;height:2px;margin:0 8px;border-radius:1px;background:var(--dsw-alias-label-caption,#a8adb5)}
.mv-toolrow .summary{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv-toolrow[data-state="error"] .summary{color:var(--dsw-alias-state-error-primary,#e5484d)}
.mv-toolrow .open{appearance:none;flex:none;margin-left:8px;border:.5px solid var(--dsw-alias-border-l1,#d0d4da);border-radius:999px;background:var(--dsw-alias-bg-base,transparent);color:var(--dsw-alias-label-secondary,#5b6068);font:inherit;font-size:11px;line-height:16px;padding:2px 9px;cursor:pointer;opacity:.72;transition:opacity .1s,background .1s}
.mv-toolrow .open:hover,.mv-toolrow .open:focus-visible{opacity:1;background:var(--dsw-alias-interactive-bg-hover-solid,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,#0f1115)}
.mv-toolrow .open:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:1px}
.mv-toolrow .thumb{flex:none;display:inline-flex;margin-left:8px;width:40px;height:24px;overflow:hidden;border-radius:4px;border:.5px solid var(--dsw-alias-border-l1,#d0d4da);background:var(--dsw-alias-bg-base,transparent)}
.mv-toolrow .thumb img{display:block;width:100%;height:100%;object-fit:cover}
`

export { CSS, TOOL_CSS }
