/* Offline regional basemap for travel planning. OSM data from bundled basemap-data.js. */
(function(){
  const D=window.TENGCHONG_BASEMAP;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const credit='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · <a href="basemap-data.js" download>本地底图数据 (ODbL)</a>';
  const anchors=[['腾冲',25.0284,98.49368],['芒市',24.4369,98.58867],['瑞丽',24.02044,97.85536],['保山',25.11471,99.15916],['龙陵',24.59618,98.69125],['界头',25.43,98.65],['潞江坝',24.92,98.83]];
  window.localBasemap=function(m){
    if(!D)return L.layerGroup();
    let pane='regionalBase', labelsPane='regionalLabels';
    if(!m.getPane(pane)){m.createPane(pane);m.getPane(pane).style.zIndex='205';m.getPane(pane).style.pointerEvents='none'}
    if(!m.getPane(labelsPane)){m.createPane(labelsPane);m.getPane(labelsPane).style.zIndex='360';m.getPane(labelsPane).style.pointerEvents='none'}
    let renderer=L.canvas({pane,padding:0.2}); const labels=L.layerGroup();
    const group=L.layerGroup(); group.getAttribution=()=>credit;
    let levels=[];
    const add=(layer,minZoom=0)=>{levels.push({layer,minZoom});};
    const shape={renderer,pane,interactive:false,smoothFactor:1.5};
    const poly=(coords,fill)=>L.polygon(coords,{...shape,stroke:false,fillColor:fill,fillOpacity:1});
    const line=(coords,color,weight,opacity=1)=>L.polyline(coords,{...shape,color,weight,opacity,lineCap:'round',lineJoin:'round'});
    // Use real roads, rivers and water/wood areas. Render in a dedicated pane beneath route pins.
    add(poly(D.wood,'#dce9d6'));add(poly(D.water,'#a4cedc'));
    add(line(D.rivers,'#91bfce',1.65,.9));
    add(line(D.minor,'#c5c3b5',1.2,.85),12);
    add(line(D.tertiary,'#d3cbb8',1.6,.9),10);
    add(line(D.secondary,'#dfcfaf',2.25,.95),9);
    add(line(D.primary,'#e2b979',2.8),8);
    add(line(D.motorway,'#dfa963',3.2));
    const active=()=>m.hasLayer(group);
    function draw(){
      if(!active()||!m._loaded)return;
      const z=m.getZoom();
      for(const {layer,minZoom} of levels){if(z>=minZoom){if(!group.hasLayer(layer))group.addLayer(layer)}else if(group.hasLayer(layer))group.removeLayer(layer)}
      m.getContainer().classList.add('local-basemap-on');
      labels.clearLayers();if(!group.hasLayer(labels))group.addLayer(labels);
      const bounds=m.getBounds().pad(.08), occupied=[];
      const label=(name,y,x,major)=>{let ll=L.latLng(y,x);if(!bounds.contains(ll))return;let p=m.latLngToContainerPoint(ll), min=major?65:48;
        if(occupied.some(a=>Math.abs(a.x-p.x)<min&&Math.abs(a.y-p.y)<24))return;occupied.push(p);
        L.marker(ll,{pane:labelsPane,interactive:false,keyboard:false,icon:L.divIcon({className:'base-town '+(major?'major':'minor'),html:esc(name),iconSize:[90,20],iconAnchor:[45,-7]})}).addTo(labels)};
      for(const [n,y,x] of anchors)label(n,y,x,true);
      for(const kind of ['city','town','suburb','village']){
        if(z<(kind==='city'?8:kind==='town'?10:kind==='suburb'?12:13))continue;
        for(const [t,n,y,x] of D.places)if(t===kind&&!anchors.some(a=>n.startsWith(a[0])&&Math.hypot(a[1]-y,a[2]-x)<.12))label(n,y,x,t==='city')
      }
    }
    group.on('add',()=>{m.on('zoomend moveend',draw);draw();});
    group.on('remove',()=>{m.off('zoomend moveend',draw);m.getContainer().classList.remove('local-basemap-on')});
    m.whenReady(draw);
    return group;
  };
})();
