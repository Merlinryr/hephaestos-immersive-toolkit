const LIGHT = "--hph-bg:#f5f5f2f0;--hph-bg-elevated:#fff;--hph-bg-input:#e6e6e1;--hph-bg-hover:#1113140f;--hph-bg-active:#1113141f;--hph-border:#11131421;--hph-border-strong:#11131457;--hph-text:#111314;--hph-text-muted:#2e3235;--hph-text-dim:#4c5256;--hph-accent:#181a1c;--hph-accent-soft:#181a1c17;--hph-accent-contrast:#f5f5f2;--hph-ok:#047857;--hph-warn:#92400e;--hph-err:#b91c1c;--hph-axis-x:#a62626;--hph-axis-y:#116640;--hph-axis-z:#1d5699;--hph-axis-w:#6d28d9;--hph-shadow:0 6px 28px #1113141f;color-scheme:light";

export const DEBUG_CSS = `.hph-root{
all:initial;
--hph-bg:#101215eb;--hph-bg-elevated:#16191df7;--hph-bg-input:#222629;--hph-bg-hover:#ffffff0f;--hph-bg-active:#ffffff1a;
--hph-border:#ffffff21;--hph-border-strong:#ffffff52;
--hph-text:#f5f4ee;--hph-text-muted:#d1d6d6;--hph-text-dim:#a4afb2;
--hph-accent:#eaeae5;--hph-accent-soft:#eaeae51f;--hph-accent-contrast:#111314;
--hph-ok:#7be0b5;--hph-warn:#efeadf;--hph-err:#f08a8a;
--hph-axis-x:#f08080;--hph-axis-y:#6dd5a8;--hph-axis-z:#7eb8f7;--hph-axis-w:#c0a3f5;
--hph-radius:17px;--hph-radius-sm:8px;--hph-control-h:32px;--hph-width:312px;
--hph-font-sans:ui-sans-serif,system-ui,-apple-system,sans-serif;--hph-font-mono:ui-monospace,SFMono-Regular,Menlo,monospace;
--hph-shadow:0 6px 32px #0006;
position:fixed;top:14px;right:14px;z-index:99999;display:flex;flex-direction:column;align-items:flex-end;gap:8px;
font:12px/1.4 var(--hph-font-sans);color:var(--hph-text);color-scheme:dark;pointer-events:none;-webkit-font-smoothing:antialiased}
.hph-root[data-theme="light"]{${LIGHT}}
@media (prefers-color-scheme:light){.hph-root[data-theme="auto"]{${LIGHT}}}
.hph-root,.hph-root *,.hph-root *::before,.hph-root *::after{box-sizing:border-box}
.hph-root [hidden]{display:none!important}
.hph-root :focus-visible{outline:2px solid var(--hph-accent);outline-offset:2px}
.hph-sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
:where(.hph-root) :where(button,input,select,textarea){font:inherit;color:inherit;margin:0;padding:0;border:0;background:none;outline:none}

.hph-pill,.hph-panel{background:var(--hph-bg);border:1px solid var(--hph-border);box-shadow:var(--hph-shadow);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);pointer-events:auto}
.hph-panel,.hph-num-box,.hph-axis-cell,.hph-xypad,.hph-sphere-pad,.hph-swatch-btn,.hph-color-alpha,.hph-pass-bar{overflow:hidden}
:is(.hph-num-box,.hph-search,.hph-text-input,.hph-textarea,.hph-select-trigger,.hph-select-search,.hph-axis-cell,.hph-color-hex,.hph-curve-preview,.hph-curve-svg,.hph-xypad,.hph-sphere-pad){background:var(--hph-bg-input);border:1px solid transparent;border-radius:var(--hph-radius-sm);transition:border-color .2s,background .2s}
:is(.hph-pill,.hph-folder-badge,.hph-num-input,.hph-unit,.hph-xypad-readout,.hph-color-hex,.hph-curve-info,.hph-stat-pill,.hph-sparkline-meta,.hph-pass-row,.hph-monitor-val){font-variant-numeric:tabular-nums;font-family:var(--hph-font-mono)}
:is(.hph-title,.hph-folder-title,.hph-label,.hph-seg-btn,.hph-monitor-val,.hph-toast){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
:is(.hph-slider-track,.hph-range-track,.hph-xypad,.hph-sphere-pad,.hph-color-sv,.hph-color-bar,.hph-curve-svg,.hph-sheet-handle,.hph-resize-handle,.hph-root[data-layout="desktop"] .hph-header){touch-action:none}
.hph-label-scrub{touch-action:pan-y}
:is(.hph-swatch-btn,.hph-color-alpha){background:conic-gradient(#80808047 25%,transparent 0 50%,#80808047 0 75%,transparent 0) 0 0/8px 8px}
:is(.hph-header,.hph-folder-head,.hph-label,.hph-unit,.hph-checkbox-wrap,.hph-axis-tag,.hph-curve-svg){user-select:none}
:is(.hph-slider-fill,.hph-range-fill,.hph-slider-thumb,.hph-xypad-puck,.hph-color-sv-cursor,.hph-color-thumb){pointer-events:none}
:is(.hph-icon-btn,.hph-search-clear,.hph-stepper-btn,.hph-pad-toggle,.hph-lock-btn,.hph-folder-chevron,.hph-sheet-handle){display:inline-flex;align-items:center;justify-content:center;color:var(--hph-text-dim);cursor:pointer;transition:background .2s,color .2s}
:is(.hph-icon-btn,.hph-search-clear,.hph-stepper-btn,.hph-pad-toggle,.hph-lock-btn,.hph-folder-head,.hph-tab,.hph-btn,.hph-curve-preset-btn):hover{background:var(--hph-bg-hover);color:var(--hph-text)}
:is(.hph-search,.hph-text-input,.hph-textarea,.hph-select-search,.hph-color-hex,.hph-select-trigger,.hph-curve-preview):hover{border-color:var(--hph-border)}
:is(.hph-search,.hph-text-input,.hph-textarea,.hph-select-search,.hph-color-hex):focus,:is(.hph-num-box,.hph-axis-cell):focus-within,.hph-select-trigger[aria-expanded="true"]{border-color:var(--hph-border-strong)}
:is(.hph-panel,.hph-folder-body,.hph-select-menu,.hph-select-list,.hph-color-panel,.hph-curve-editor,.hph-telemetry,.hph-sparkline-wrap,.hph-passes){display:flex;flex-direction:column}
:is(.hph-header,.hph-search-wrap,.hph-footer,.hph-folder-head,.hph-label-wrap,.hph-control,.hph-slider-wrap,.hph-select-trigger,.hph-axis-cell,.hph-color-row,.hph-monitor-row){display:flex;align-items:center}

.hph-pill{display:none;align-items:center;gap:8px;min-height:39px;padding:0 14px;border-radius:var(--hph-radius);color:var(--hph-text);font-size:12px;font-weight:500;cursor:pointer;transition:background .2s,color .2s}
.hph-pill:hover{background:var(--hph-bg-elevated)}
.hph-pill span:last-child{color:var(--hph-text-dim);font-size:11px}
.hph-panel{position:relative;width:var(--hph-width);max-width:calc(100vw - 28px);max-height:calc(100dvh - 28px);border-radius:var(--hph-radius)}
.hph-root[data-layout="desktop"][data-view="collapsed"] .hph-panel{display:none}
.hph-root[data-layout="desktop"][data-view="collapsed"] .hph-pill{display:inline-flex}
.hph-sheet-handle{display:none;flex:none;height:22px;width:100%;cursor:grab}
.hph-sheet-handle::before{content:"";width:36px;height:4px;border-radius:99em;background:var(--hph-border-strong)}
.hph-resize-handle{position:absolute;left:-3px;top:0;bottom:0;width:6px;z-index:2;cursor:ew-resize}.hph-resize-handle:hover{background:var(--hph-accent-soft)}
.hph-header{justify-content:space-between;gap:8px;flex:none;padding:13px 19px 10px;border-bottom:1px solid var(--hph-border)}
.hph-title{min-width:0;font-size:14px;font-weight:560;letter-spacing:-.01em;color:var(--hph-text)}
.hph-header-actions{display:flex;gap:2px;flex:none;margin-right:-6px}
.hph-icon-btn{min-width:28px;min-height:28px;border-radius:10px}
:is(.hph-icon-btn,.hph-btn):active{background:var(--hph-bg-active)}
.hph-search-wrap{position:relative;flex:none;padding:8px 19px 6px}
.hph-search{width:100%;height:var(--hph-control-h);padding:0 28px 0 10px;font-size:12px}.hph-search::placeholder{color:var(--hph-text-dim)}
.hph-search-clear{position:absolute;right:23px;width:22px;height:22px;border-radius:6px}
.hph-tabs{display:flex;gap:2px;flex:none;margin:4px 19px 6px;padding:3px;background:var(--hph-bg-input);border-radius:11px;overflow-x:auto}
.hph-tab{flex:1 0 auto;min-height:26px;padding:0 10px;color:var(--hph-text-dim);border-radius:8px;font-size:11.5px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background .2s,color .2s}
:is(.hph-tab[aria-selected="true"],.hph-seg-btn[aria-checked="true"],.hph-btn-accent){background:var(--hph-accent);color:var(--hph-accent-contrast);font-weight:560}
:is(.hph-pad-toggle[aria-expanded="true"],.hph-lock-btn[aria-pressed="true"],.hph-curve-preset-btn[aria-pressed="true"]){background:var(--hph-accent-soft);color:var(--hph-text)}
.hph-body{flex:1;min-height:0;overflow:hidden auto;padding:4px 0 10px;overscroll-behavior:contain}
:is(.hph-body,.hph-select-list){scrollbar-width:thin;scrollbar-color:var(--hph-border-strong) transparent}
:is(.hph-body,.hph-select-list)::-webkit-scrollbar{width:6px;height:6px}
:is(.hph-body,.hph-select-list)::-webkit-scrollbar-thumb{background:var(--hph-border-strong);border-radius:99em}
.hph-empty{padding:18px 19px;text-align:center;color:var(--hph-text-dim);font-size:12px}
.hph-footer{justify-content:space-between;gap:4px;flex:none;padding:10px 19px 12px;border-top:1px solid var(--hph-border)}
.hph-toast{position:absolute;left:50%;bottom:58px;transform:translateX(-50%);z-index:10;max-width:calc(100% - 24px);padding:6px 12px;background:var(--hph-bg-elevated);border:1px solid var(--hph-border-strong);border-radius:10px;box-shadow:var(--hph-shadow);font-size:11.5px;pointer-events:none}

.hph-folder{margin:2px 0}
.hph-folder-head{gap:6px;width:100%;min-height:30px;padding:0 19px;color:var(--hph-text-dim);text-align:left;cursor:pointer;transition:background .2s,color .2s}
.hph-folder-chevron{width:13px;height:13px;flex:none;color:var(--hph-text-dim);transition:transform .16s}
.hph-folder-head[aria-expanded="true"] .hph-folder-chevron{transform:rotate(90deg)}
.hph-folder-title{flex:1;min-width:0;font-size:11px;font-weight:560;letter-spacing:.04em;text-transform:uppercase}
.hph-folder-badge{flex:none;padding:1px 6px;background:var(--hph-accent-soft);color:var(--hph-text);border-radius:99em;font-size:10px}
.hph-folder-body{gap:1px;padding:2px 0 6px}
.hph-separator{height:1px;margin:8px 19px;background:var(--hph-border)}
.hph-separator:not(:empty){display:flex;align-items:center;gap:8px;height:auto;background:none;color:var(--hph-text-dim);font-size:10.5px;font-weight:560;letter-spacing:.04em;text-transform:uppercase}
.hph-separator:not(:empty)::before,.hph-separator:not(:empty)::after{content:"";flex:1;height:1px;background:var(--hph-border)}

.hph-row{display:flex;flex-direction:column;padding:1px 19px}
.hph-row-main{display:grid;grid-template-columns:minmax(72px,38%) minmax(0,1fr);align-items:center;gap:10px;min-height:34px;min-width:0}
.hph-row-stacked .hph-row-main{display:flex;flex-direction:column;align-items:stretch;gap:5px;padding:4px 0}
.hph-label-wrap,.hph-control{gap:5px;min-width:0}.hph-control{width:100%}
.hph-label{min-width:0;font-size:12px;color:var(--hph-text-muted)}
.hph-label-scrub{cursor:ew-resize}.hph-label-scrub:hover{color:var(--hph-text)}
.hph-mod-dot{width:5px;height:5px;flex:none;border-radius:99em}
[data-modified="true"] .hph-mod-dot{background:var(--hph-accent)}
.hph-drawer{margin:4px 0 6px;padding:10px;background:var(--hph-bg-elevated);border:1px solid var(--hph-border);border-radius:12px}

.hph-slider-wrap{gap:8px;width:100%;min-width:0}
.hph-slider-track,.hph-range-track{position:relative;flex:1;min-width:44px;height:4px;background:var(--hph-border);border-radius:99em;cursor:ew-resize}.hph-slider-track:active,.hph-range-track:active{cursor:grabbing}
.hph-slider-track::after,.hph-range-track::after,.hph-color-bar::after{content:"";position:absolute;inset:-10px 0}
.hph-slider-fill,.hph-range-fill{position:absolute;top:0;bottom:0;left:0;background:var(--hph-accent);border-radius:99em}
.hph-slider-thumb{position:absolute;top:50%;width:13px;height:13px;transform:translate(-50%,-50%);background:var(--hph-accent);border:2px solid var(--hph-bg);border-radius:50%;box-shadow:0 1px 4px #0007;transition:transform .15s}
:is(.hph-slider-track,.hph-range-track):hover .hph-slider-thumb{transform:translate(-50%,-50%) scale(1.15)}
.hph-num-box{display:inline-flex;align-items:center;flex:1 1 auto;min-width:0;max-width:100%;height:var(--hph-control-h)}
.hph-slider-wrap>.hph-num-box{flex:none;width:68px}
.hph-num-input{flex:1;width:0;min-width:30px;height:100%;padding:0 6px;font-size:11px;text-align:right}
.hph-num-input{appearance:textfield;-moz-appearance:textfield}.hph-num-input::-webkit-inner-spin-button,.hph-num-input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}.hph-num-input:not(:focus,:disabled){cursor:ew-resize;user-select:none}
.hph-unit{flex:none;padding-right:6px;color:var(--hph-text-dim);font-size:10px}
.hph-stepper-btn{flex:none;width:22px;height:100%}
.hph-range-inputs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;width:100%}
.hph-switch{position:relative;display:inline-flex;align-items:center;flex:none;width:34px;height:18px;padding:2px;background:var(--hph-bg-input);border:1px solid var(--hph-border);border-radius:99em;cursor:pointer;transition:background .2s,border-color .2s}
.hph-switch-thumb{width:12px;height:12px;background:var(--hph-text-dim);border-radius:99em;transition:transform .16s,background .16s}
.hph-switch[aria-checked="true"]{background:var(--hph-accent);border-color:var(--hph-accent)}
.hph-switch[aria-checked="true"] .hph-switch-thumb{transform:translateX(16px);background:var(--hph-accent-contrast)}
.hph-switch-text{font-size:11.5px;color:var(--hph-text-dim);margin-left:7px}
.hph-checkbox-wrap{display:inline-flex;align-items:center;gap:6px;cursor:pointer;color:var(--hph-text-muted)}
.hph-checkbox{width:15px;height:15px;accent-color:var(--hph-accent);cursor:pointer}
.hph-text-input,.hph-textarea{width:100%;padding:5px 8px;font-size:12px}
.hph-text-input{height:var(--hph-control-h)}
.hph-textarea{min-height:58px;resize:vertical;font:11px/1.45 var(--hph-font-mono)}
.hph-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:30px;padding:0 9px;color:var(--hph-text-muted);border-radius:10px;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background .2s,color .2s}
.hph-btn-accent:hover{background:var(--hph-accent);color:var(--hph-accent-contrast);filter:brightness(.94)}
.hph-btn-danger{color:var(--hph-err)}
.hph-btn-danger:hover{background:#dc262624;color:var(--hph-err)}
.hph-btn-row{display:flex;flex-wrap:wrap;gap:4px;width:100%}.hph-btn-row>.hph-btn{flex:1 1 auto}.hph-body .hph-btn-row{padding:4px 19px}

.hph-select{position:relative;width:100%;min-width:0}
.hph-select-trigger{justify-content:space-between;gap:6px;width:100%;min-height:var(--hph-control-h);padding:0 9px;font-size:12px;text-align:left;cursor:pointer}
.hph-select-value{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hph-select-caret{flex:none;color:var(--hph-text-dim);transition:transform .16s}
.hph-select-trigger[aria-expanded="true"] .hph-select-caret{transform:rotate(180deg)}
.hph-select-menu{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:20;gap:4px;padding:5px;background:var(--hph-bg-elevated);border:1px solid var(--hph-border);border-radius:12px;box-shadow:var(--hph-shadow)}
.hph-select-menu[data-placement="top"]{top:auto;bottom:calc(100% + 4px)}
.hph-select-search{width:100%;height:28px;padding:0 8px;font-size:11.5px}
.hph-select-list{gap:1px;max-height:180px;overflow-y:auto}
.hph-select-option{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:28px;padding:3px 8px;color:var(--hph-text-muted);border-radius:7px;font-size:12px;text-align:left;cursor:pointer;transition:background .15s,color .15s}
:is(.hph-select-option:hover,.hph-select-option[data-active="true"]){background:var(--hph-bg-hover);color:var(--hph-text)}
.hph-select-option[aria-selected="true"]{background:var(--hph-accent-soft);color:var(--hph-text);font-weight:560}
.hph-segmented{display:flex;width:100%;padding:3px;gap:2px;background:var(--hph-bg-input);border-radius:11px}
.hph-seg-btn{flex:1 1 0;min-width:0;min-height:calc(var(--hph-control-h) - 6px);padding:0 6px;color:var(--hph-text-dim);border-radius:8px;font-size:11.5px;font-weight:500;cursor:pointer;transition:background .2s,color .2s}
.hph-seg-btn:hover{color:var(--hph-text)}

.hph-vec-grid{display:grid;gap:5px;width:100%;min-width:0}
.hph-vec-grid-2,.hph-vec-grid-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.hph-vec-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.hph-axis-cell{height:var(--hph-control-h);min-width:0}
.hph-axis-tag{display:inline-flex;align-items:center;justify-content:center;width:18px;height:100%;flex:none;border-right:1px solid var(--hph-border);font:600 9.5px var(--hph-font-mono);text-transform:uppercase;color:var(--hph-text-dim)}
.hph-axis-tag[data-axis="x"]{color:var(--hph-axis-x)}
.hph-axis-tag[data-axis="y"]{color:var(--hph-axis-y)}
.hph-axis-tag[data-axis="z"]{color:var(--hph-axis-z)}
.hph-axis-tag[data-axis="w"]{color:var(--hph-axis-w)}
.hph-pad-toggle,.hph-lock-btn{min-width:26px;min-height:26px;border-radius:8px}
.hph-xypad,.hph-sphere-pad{position:relative;width:100%;aspect-ratio:1;max-height:160px;cursor:crosshair}
.hph-sphere-pad{border-radius:99em;max-width:160px;margin:0 auto}
.hph-xypad-canvas,.hph-swatch-fill{display:block;width:100%;height:100%}
.hph-xypad-puck{position:absolute;width:12px;height:12px;transform:translate(-50%,-50%);background:var(--hph-accent);border:2px solid var(--hph-bg);border-radius:50%;box-shadow:0 1px 4px #0007}
.hph-xypad-readout{margin-top:5px;font-size:10.5px;color:var(--hph-text-dim);text-align:center}

.hph-color-row{gap:7px;width:100%;min-width:0}
.hph-swatch-btn{position:relative;flex:none;width:24px;height:24px;padding:2px;border:1px solid var(--hph-border-strong);border-radius:50%;cursor:pointer;transition:transform .15s,border-color .2s}
.hph-swatch-btn:hover{transform:scale(1.08);border-color:var(--hph-accent)}
.hph-swatch-fill{border-radius:50%}
.hph-color-hex{flex:1;min-width:0;height:var(--hph-control-h);padding:0 8px;font-size:11.5px}
.hph-color-panel{gap:9px;width:100%}
.hph-color-sv{position:relative;width:100%;height:126px;background-image:linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,transparent);border:1px solid var(--hph-border);border-radius:10px;cursor:crosshair}
.hph-color-sv-cursor,.hph-color-thumb{position:absolute;width:13px;height:13px;transform:translate(-50%,-50%);border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 1px #0009}
.hph-color-thumb{top:50%}
.hph-color-bar{position:relative;width:100%;height:8px;border:1px solid var(--hph-border);border-radius:99em;cursor:pointer}
.hph-color-hue{background:linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)}
.hph-color-modes,.hph-color-swatches,.hph-curve-presets,.hph-stat-pills{display:flex;flex-wrap:wrap;gap:5px}
.hph-color-channels{display:grid;grid-template-columns:repeat(auto-fit,minmax(44px,1fr));gap:5px}
.hph-swatch-chip{flex:none;width:20px;height:20px;aspect-ratio:1;padding:0;border:1px solid var(--hph-border-strong);border-radius:50%;cursor:pointer;transition:transform .15s}
.hph-swatch-chip:hover{transform:scale(1.12)}
.hph-swatch-chip[aria-pressed="true"]{box-shadow:0 0 0 2px var(--hph-bg-elevated),0 0 0 3.5px var(--hph-accent)}

.hph-curve-preview{display:block;width:100%;height:28px;cursor:pointer}
.hph-curve-editor,.hph-telemetry{gap:7px}.hph-telemetry{padding:8px 19px 6px}
.hph-curve-svg{display:block;width:100%;height:140px}
.hph-curve-preset-btn{padding:3px 7px;min-height:24px;color:var(--hph-text-dim);border-radius:7px;font-size:10.5px;cursor:pointer;transition:background .15s,color .15s}
.hph-curve-info,.hph-sparkline-meta{font-size:10.5px;color:var(--hph-text-dim)}

.hph-stat-pills{gap:4px 10px}
.hph-stat-pill{display:inline-flex;align-items:center;gap:5px;color:var(--hph-text-dim);font-size:11px}
.hph-status-dot{width:6px;height:6px;flex:none;border-radius:99em;background:var(--hph-ok)}
.hph-sparkline-wrap{gap:4px;padding:6px 8px;background:var(--hph-bg-hover);border-radius:var(--hph-radius-sm)}
.hph-sparkline-canvas{display:block;width:100%;height:34px}
.hph-sparkline-meta{display:flex;justify-content:space-between}
.hph-passes{gap:4px}
.hph-pass-row{display:grid;grid-template-columns:minmax(64px,1fr) 72px auto;align-items:center;gap:8px;font-size:10.5px;color:var(--hph-text-dim)}
.hph-pass-bar{height:3px;background:var(--hph-border);border-radius:99em}
.hph-pass-fill{height:100%;background:var(--hph-accent);border-radius:99em}
.hph-monitor-row{justify-content:space-between;gap:8px;padding:2px 19px;min-height:24px}
.hph-monitor-val{font-size:11px;color:var(--hph-text-dim);text-align:right}

@media (max-width:375px){
.hph-root :is(.hph-header,.hph-folder-head,.hph-row,.hph-footer,.hph-telemetry,.hph-monitor-row,.hph-body .hph-btn-row){padding-inline:12px}
.hph-root .hph-search-wrap{padding-inline:12px}
.hph-root .hph-search-clear{right:16px}
.hph-root :is(.hph-tabs,.hph-separator){margin-inline:12px}
}

.hph-root[data-layout="mobile"]{top:auto;left:0;right:0;bottom:0;align-items:stretch}
.hph-root[data-layout="mobile"] .hph-resize-handle{display:none}
.hph-root[data-layout="mobile"] .hph-sheet-handle{display:flex;min-width:44px;min-height:44px}
.hph-root[data-layout="mobile"][data-detent="closed"] .hph-panel{display:none}
.hph-root[data-layout="mobile"][data-detent="closed"] .hph-pill{display:inline-flex;position:fixed;right:calc(12px + env(safe-area-inset-right));bottom:calc(12px + env(safe-area-inset-bottom));min-width:44px;min-height:44px;padding:0 15px}
.hph-root[data-layout="mobile"]:not([data-detent="closed"]) .hph-panel{position:fixed;left:0;right:0;bottom:0;top:auto;width:100%;max-width:100vw;max-height:calc(100dvh - env(safe-area-inset-top));border-radius:20px 20px 0 0;border-width:1px 0 0;padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);transition:height .22s cubic-bezier(.22,1,.36,1)}
.hph-root[data-layout="mobile"][data-detent="peek"] .hph-panel{height:34dvh}
.hph-root[data-layout="mobile"][data-detent="half"] .hph-panel{height:56dvh}
.hph-root[data-layout="mobile"][data-detent="full"] .hph-panel{height:88dvh}
.hph-root[data-layout="mobile"] .hph-slider-wrap>.hph-num-box{width:96px}
.hph-root[data-layout="mobile"] .hph-color-channels{grid-template-columns:repeat(2,minmax(0,1fr))}
.hph-color-modes button{min-height:26px}
@media (max-width:640px),(pointer:coarse){
.hph-root{--hph-control-h:40px}
.hph-root :is(input,textarea,select){font-size:16px}
.hph-root .hph-search{padding-right:46px}
.hph-root .hph-axis-tag{width:24px}
.hph-root .hph-color-bar{height:20px}
.hph-root :is(.hph-btn,.hph-seg-btn,.hph-select-option,.hph-select-trigger,.hph-checkbox-wrap,.hph-icon-btn,.hph-tab,.hph-folder-head,.hph-curve-preset-btn,.hph-swatch-btn,.hph-pad-toggle,.hph-lock-btn,.hph-search-clear,.hph-stepper-btn,.hph-curve-preview,.hph-swatch-chip,.hph-color-modes button){min-height:40px}
.hph-root :is(.hph-icon-btn,.hph-pad-toggle,.hph-lock-btn,.hph-search-clear,.hph-swatch-btn,.hph-swatch-chip,.hph-stepper-btn,.hph-checkbox-wrap){min-width:40px}
.hph-root .hph-checkbox-wrap{justify-content:center}
.hph-root .hph-swatch-btn{width:40px;height:40px;padding:8px;background:none;border:0}
.hph-root .hph-swatch-fill{border:1px solid var(--hph-border-strong)}
.hph-root :is(.hph-pill,.hph-sheet-handle){min-width:44px;min-height:44px}
.hph-root .hph-switch{width:44px;height:24px;padding:3px}
.hph-root .hph-switch::after{content:"";position:absolute;inset:-8px -4px}
.hph-root .hph-switch-thumb{width:16px;height:16px}
.hph-root .hph-switch[aria-checked="true"] .hph-switch-thumb{transform:translateX(20px)}
.hph-root .hph-slider-thumb{width:18px;height:18px}
.hph-root :is(.hph-slider-track,.hph-range-track,.hph-color-bar)::after{inset:-14px 0}
}
@media (prefers-reduced-motion:reduce){.hph-root,.hph-root *,.hph-root *::before,.hph-root *::after{transition-duration:0s!important;animation-duration:0s!important}}
@media (forced-colors:active){
:is(.hph-panel,.hph-pill,.hph-btn,.hph-num-box,.hph-axis-cell,.hph-select-trigger,.hph-select-menu,.hph-slider-track,.hph-range-track,.hph-switch,.hph-toast,.hph-drawer,.hph-stat-pill){background:Canvas;color:CanvasText;border-color:ButtonBorder}
:is(.hph-slider-fill,.hph-range-fill,.hph-pass-fill,.hph-switch[aria-checked="true"],.hph-seg-btn[aria-checked="true"],.hph-tab[aria-selected="true"],.hph-btn-accent){background:Highlight;color:HighlightText;border-color:Highlight}
.hph-root :focus-visible{outline:2px solid Highlight}
}`;

export function ensureStyles(doc: Document | undefined = globalThis.document): void {
  if (!doc || doc.querySelector("style[data-hephaestos-debug]")) return;
  const style = doc.createElement("style");
  style.setAttribute("data-hephaestos-debug", "");
  style.textContent = DEBUG_CSS;
  (doc.head ?? doc.documentElement)?.appendChild(style);
}
