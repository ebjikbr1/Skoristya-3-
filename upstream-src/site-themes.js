
// Screen-awake controller is shared by both interfaces and survives in the outer profile shell.
(()=>{if(window.top!==window||window.RailScreenAwake||document.getElementById('railAwakeScript'))return;const s=document.createElement('script');s.id='railAwakeScript';s.src='/screen-awake.js';document.head.append(s);})();
/* Compatibility for already installed pages: only the original interface.
 * No stylesheet injection, theme picker, alternate DOM or live bridges. */
(()=>{
  'use strict';
  const KEY='speeds2-site-theme';
  try{localStorage.setItem(KEY,'original');localStorage.setItem('rail-menu-style','krem');}catch{}
  document.documentElement.dataset.siteTheme='original';
  const clean=()=>{
    for(const id of ['siteThemePicker','speeds2RailNavigation','siteThemesCSS','approvedRailV2CSS','creamOrangeLiveCSS','creamProfileReferenceCSS','creamProfileLiveArtworkCSS','creamProfileLiveBridgeJS','creamReferenceBridgeJS'])document.getElementById(id)?.remove();
  };
  clean();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',clean,{once:true});
  window.Speeds2Theme={get:()=> 'original',set:()=> 'original'};
})();
