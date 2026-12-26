/* Optional official AMap JS API 2.0, preserving the no-key site as fallback.
   The public configuration contains only a restricted browser Key and an HTTPS proxy.
   No secrets or geolocation are read or stored in this app. */
(() => {
  'use strict';
  const cfg=window.TC_AMAP_CONFIG;
  if(!cfg?.key||(!cfg?.serviceHost&&!cfg?.securityJsCode))return;
  if(cfg.expiresAt&&Date.now()>=Date.parse(cfg.expiresAt))return;
  let security;
  if(cfg.serviceHost){
    try { const service=new URL(cfg.serviceHost); if(service.protocol!=='https:'||service.username||service.password||service.search||service.hash||!service.pathname.endsWith('/_AMapService'))return;security={serviceHost:service.href.replace(/\/$/,'')}; } catch { return; }
  }else{
    // Temporary personal trip/demo mode. The owner has explicitly accepted public exposure;
    // the official SDK requires the matching JS security code for newly issued keys.
    security={securityJsCode:cfg.securityJsCode};
  }
  const get=id=>document.getElementById(id);
  const atlasVisible=()=>typeof isAtlasMapVisible==='function'&&isAtlasMapVisible();
  let sdkPromise,AM,atlas,atlasMarkers=[],atlasReady=false,atlasInit,routeMaps=new Map(),routeGeneration=0;
  const paths=new Map();
  window._AMapSecurityConfig=security;
  function loadSdk(){
    if(sdkPromise)return sdkPromise;
    sdkPromise=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      const timeout=setTimeout(()=>reject(new Error('AMap loader timeout')),16000);
      script.src='https://webapi.amap.com/loader.js';
      script.async=true;
      script.onerror=()=>{clearTimeout(timeout);reject(new Error('AMap loader failed'));};
      script.onload=()=>{
        if(!window.AMapLoader){clearTimeout(timeout);reject(new Error('AMap loader missing'));return;}
        window.AMapLoader.load({key:cfg.key,version:'2.0',plugins:['AMap.Driving','AMap.Walking','AMap.Scale','AMap.ToolBar']}).then(am=>{AM=am;clearTimeout(timeout);resolve(am);},e=>{clearTimeout(timeout);reject(e);});
      };
      document.head.appendChild(script);
    });
    return sdkPromise;
  }
  const loc=p=>gcj(p);
  const ll=p=>new AM.LngLat(...loc(p));
  const valid=p=>{try {const c=loc(p);return c.length===2&&c.every(Number.isFinite)&&c[0]>95&&c[0]<102&&c[1]>22&&c[1]<29;}catch{return false;}};
  const exact=p=>!['hotel','airport'].includes(p.id)&&!!(AMAP_COORDS[p.id]||p.coords?.precision==='POI'||p.precision==='门店参考点');
  const detail=p=>{
    if(p.id==='hotel'||p.id==='airport'||p.id==='library'){
      openModal('<h2>'+esc(p.name)+'</h2><p class="sub">请在高德核对实际地址、入口和接驳地点。</p><div class="actions">'+link(amapPlaceLink(p),'高德查地址 / 导航')+'</div>');
    }else if(p.eat)openFood(p.id);else if(by(p.id))showPlace(p.id);
  };
  function createPin(p,label,route=false){
    const e=document.createElement('div');
    e.className='native-pin'+(route?' route':'')+(p.eat?' eat':!route&&p.score<65?' low':!route&&p.score<80?' mid':'')+(!exact(p)?' approx':'');
    if(label===undefined&&p.eat)e.innerHTML=foodIcon;else e.textContent=label??p.score;
    return e;
  }
  function marker(p,content,callback,label){
    const m=new AM.Marker({position:ll(p),anchor:'center',offset:new AM.Pixel(0,0),content,title:p.name+(exact(p)?'':'（区域参考）'),zIndex:120});
    if(label){const div=document.createElement('div');div.className='native-route-label';div.textContent=label;m.setLabel({content:div.outerHTML,direction:'right',offset:new AM.Pixel(4,0)});}
    m.on('click',callback);
    return m;
  }
  function addControls(m){
    if(AM.Scale)m.addControl(new AM.Scale());
    if(AM.ToolBar)m.addControl(new AM.ToolBar({position:'RT'}));
  }
  function waitMap(m){
    return new Promise((resolve,reject)=>{
      let timer=setTimeout(()=>reject(new Error('Map render timeout')),12000);
      m.on('complete',()=>{clearTimeout(timer);resolve();});
      m.on('error',()=>{clearTimeout(timer);reject(new Error('Map load error'));});
    });
  }
  function fitPoints(m,points){
    const coords=points.filter(valid).map(loc);if(!coords.length)return;
    let xs=coords.map(c=>c[0]),ys=coords.map(c=>c[1]),a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys),d=Math.max(...ys);
    if(b-a<0.0005&&d-c<0.0005){m.setZoomAndCenter(15,[a,c],true);return;}
    const xpad=Math.max((b-a)*.12,0.001),ypad=Math.max((d-c)*.15,0.001);
    m.setBounds(new AM.Bounds([a-xpad,c-ypad],[b+xpad,d+ypad]),true,[35,35,35,35]);
    if(m.getZoom()>15)m.setZoom(15,true);
  }
  function atlasPins(){
    if(!atlasReady||!atlasVisible())return;
    if(atlasMarkers.length)atlas.remove(atlasMarkers);
    atlasMarkers=[];
    const groups=[];
    for(const p of shown.filter(valid)){
      const q=atlas.lngLatToContainer(ll(p));let x=q.getX(),y=q.getY();
      let g=groups.find(g=>Math.hypot(g.x-x,g.y-y)<45);
      if(g)g.ps.push(p);else groups.push({x,y,ps:[p]});
    }
    for(const g of groups){
      const p=g.ps.find(z=>z.id===atlasSelected?.id)||g.ps[0],n=g.ps.length,selected=g.ps.some(z=>z.id===atlasSelected?.id);
      if(n===1){const el=createPin(p);if(selected)el.classList.add('is-selected');const mk=marker(p,el,()=>selectAtlasPlace(p,true),selected?shortName(p):undefined);if(selected)mk.setzIndex?.(400);atlasMarkers.push(mk);continue;}
      const e=document.createElement('div');e.className='native-pin cluster'+(selected?' is-selected':'');e.textContent=n+' 处';
      atlasMarkers.push(marker(p,e,()=>{
        let zoom=atlas.getZoom(),q=loc(p),spread=g.ps.some(v=>Math.hypot(loc(v)[0]-q[0],loc(v)[1]-q[1])>.0006);
        selectAtlasPlace(p,true,g.ps,false);
        if(spread&&zoom<15){atlas.setZoomAndCenter(Math.min(15,zoom+2),q);return;}
        atlasPins();
      }));
    }
    if(atlasMarkers.length)atlas.add(atlasMarkers);
  }
  async function showAtlas(){
    if(!atlasVisible())return;
    if(atlasReady){try{atlas.resize?.()}catch{};fitPoints(atlas,shown);atlasPins();return;}
    if(atlasInit)return atlasInit;
    atlasInit=(async()=>{
      await loadSdk();if(!atlasVisible())return;
      const el=get('nativeAtlas');el.hidden=false;
      atlas=new AM.Map(el,{center:[98.55,24.88],zoom:9,viewMode:'2D',resizeEnable:true,scrollWheel:false,showIndoorMap:false});
      await waitMap(atlas);
      if(!atlasVisible()){atlas.destroy();atlas=null;el.hidden=true;return;}
      addControls(atlas);atlasReady=true;el.classList.add('ready');el.parentNode.classList.add('has-native');
      atlas.on('zoomend',atlasPins);atlas.on('moveend',atlasPins);
      fitPoints(atlas,shown);atlasPins();
      get('mapmsg').textContent='高德底图 · 虚线为片区参考';
    })().catch(()=>{if(atlas)try{atlas.destroy()}catch{};atlas=null;atlasReady=false;get('nativeAtlas').hidden=true;}).finally(()=>{atlasInit=null;});
    return atlasInit;
  }
  window.tcNativeAtlasRefresh=()=>{if(atlasVisible())showAtlas()};
  window.tcNativeHideAtlas=()=>{if(atlasReady&&atlas){try{atlas.destroy()}catch{};atlas=null;atlasMarkers=[];atlasReady=false;let el=get('nativeAtlas');el.classList.remove('ready');el.hidden=true;el.parentNode.classList.remove('has-native');}};
  window.tcNativeAtlasHighlight=()=>atlasPins();
  window.tcNativeSelect=(p,zoom=false)=>{if(atlasReady&&atlasVisible()&&valid(p)){if(zoom)atlas.setZoomAndCenter(Math.max(13,atlas.getZoom()),loc(p),true);else atlas.setCenter(loc(p),true);atlasPins()}};
  window.tcNativeLocate=p=>{if(atlasReady&&atlasVisible()&&valid(p))atlas.setZoomAndCenter(15,loc(p),true)};
  function destroyDay(){
    routeGeneration++;
    for(const v of routeMaps.values())try{v.destroy()}catch{}
    routeMaps.clear();
  }
  window.tcNativeDestroyDay=destroyDay;
  function getRoute(plan){
    const pts=plan.road.filter(valid);if(pts.length<2)return Promise.reject(new Error('No route points'));
    const id=plan.type+'|'+pts.map(p=>loc(p).join(',')).join(';');
    if(paths.has(id))return paths.get(id);
    const query=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Road route timeout')),12000);
      const done=(status,result)=>{
        clearTimeout(timer);
        const route=result?.routes?.[0];
        const path=route?.steps?.flatMap(s=>s.path||[])||[];
        if(status!=='complete'||path.length<2){reject(new Error('Road route not available'));return;}
        resolve({path,distance:route.distance,time:route.time});
      };
      try {
        if(plan.type==='walk'){
          const walking=new AM.Walking();walking.search(ll(pts[0]),ll(pts.at(-1)),done);
        }else{
          const driving=new AM.Driving({policy:AM.DrivingPolicy.LEAST_TIME,hideMarkers:true});
          driving.search(ll(pts[0]),ll(pts.at(-1)),{waypoints:pts.slice(1,-1).map(ll)},done);
        }
      }catch(e){clearTimeout(timer);reject(e);}
    }).catch(e=>{paths.delete(id);throw e;});
    paths.set(id,query);return query;
  }
  function byRouteStop(plan){
    const seen=new Set(),out=[];
    plan.points.forEach((p,i)=>{if(!valid(p)||seen.has(p.id))return;seen.add(p.id);out.push({p,i});});
    return out;
  }
  async function drawNativeDay(plan,card,gen){
    const el=card.querySelector('.native-route-map');if(!el||routeMaps.has(card)||!card.isConnected||gen!==routeGeneration)return;
    await loadSdk();if(gen!==routeGeneration||!card.isConnected||get('days').hidden||routeMaps.has(card))return;
    el.hidden=false;
    const pts=byRouteStop(plan),center=loc(pts[0].p);
    const nmap=new AM.Map(el,{center,zoom:11,viewMode:'2D',resizeEnable:true,scrollWheel:false,showIndoorMap:false});
    routeMaps.set(card,nmap);
    try {
      const [_,rr]=await Promise.all([waitMap(nmap),getRoute(plan)]);
      if(gen!==routeGeneration||!card.isConnected||get('days').hidden){if(routeMaps.get(card)===nmap){nmap.destroy();routeMaps.delete(card);}return;}
      addControls(nmap);
      const routeLine=new AM.Polyline({path:rr.path,strokeColor:'#16705b',strokeWeight:6,strokeOpacity:.92,isOutline:true,outlineColor:'#fff',borderWeight:1.5,lineJoin:'round',zIndex:40});
      const marks=pts.map(({p,i})=>{
        const label=p.id==='hotel'?'宿':p.id==='airport'?'机':p.eat?'餐':String(i);
        const name=(p.id==='hotel'?'和顺住宿区':shortName(p))+(exact(p)?'':' · 参考');
        return marker(p,createPin(p,label,true),()=>detail(p),name);
      });
      nmap.add([routeLine,...marks]);nmap.setFitView([routeLine,...marks],true,[50,50,50,50],15);
      el.classList.add('ready');
      const field=card.querySelector('.route-caption');
      const existing=field.querySelector('.native-route-metric');if(existing)existing.remove();
      const metric=document.createElement('strong');metric.className='native-route-metric';
      const vals=[];if(Number(rr.distance)>0)vals.push((Number(rr.distance)/1000).toFixed(1)+' 公里');if(Number(rr.time)>0){const mins=Math.round(Number(rr.time)/60);vals.push((mins>=60?Math.floor(mins/60)+' 小时 ':'')+(mins%60)+' 分钟');}
      metric.textContent=vals.length?'高德估算 '+vals.join(' / ')+'。':'高德参考路线。';field.prepend(metric);
    }catch{
      if(routeMaps.get(card)===nmap){try{nmap.destroy()}catch{};routeMaps.delete(card);}
      el.hidden=true; // existing working keyless iframe remains visible
    }
  }
  window.tcNativeDayRefresh=async plans=>{
    if(get('days').hidden||!plans?.length)return;
    const gen=routeGeneration, cards=[...get('dailyRoutes').querySelectorAll('.daily-route')];
    for(let i=0;i<plans.length;i++){
      try{await drawNativeDay(plans[i],cards[i],gen)}catch{}
      if(gen!==routeGeneration)break;
    }
  };
  let hotelLookup;
  async function resolveHotel(){
    if(typeof HOTEL_POI!=='undefined'&&HOTEL_POI)return;
    if(hotelLookup)return hotelLookup;
    hotelLookup=(async()=>{
      const am=await loadSdk();
      await new Promise((resolve,reject)=>{let timer=setTimeout(()=>reject(new Error('PlaceSearch plugin timeout')),12000);am.plugin('AMap.PlaceSearch',()=>{clearTimeout(timer);resolve()})});
      const ps=new am.PlaceSearch({city:'530581',citylimit:true,pageSize:10,pageIndex:1,extensions:'base'});
      const run=(q)=>new Promise(resolve=>{const timer=setTimeout(()=>resolve([]),10000);ps.search(q,(status,result)=>{clearTimeout(timer);resolve(status==='complete'?(result?.poiList?.pois||[]):[])})});
      const norm=x=>String(x||'').replace(/縂|總/g,'总').replace(/\s/g,'');
      for(const query of ['腾冲縂理大院','总理大院']){
        const results=await run(query);
        const candidate=results.find(v=>norm(v.name).includes('总理大院')&&v.id&&v.location&&(/水碓|和顺|尹家坡|刘家/.test(v.address||'')||v.adcode==='530581'||v.citycode==='0875'));
        if(candidate){let loc=candidate.location;const coords=[Number(loc.lng??loc.getLng?.()),Number(loc.lat??loc.getLat?.())];if(coords.every(Number.isFinite)){setHotelPoi({id:candidate.id,name:candidate.name,coords,address:candidate.address||''});return;}}
      }
    })().catch(()=>{}).finally(()=>{hotelLookup=null});
    return hotelLookup;
  }
  window.tcNativePage=page=>{
    if(page==='atlas'&&atlasVisible())showAtlas();
    if(page==='days')window.tcNativeDayRefresh(dayRoutePlans);
    if(page==='hotel')resolveHotel();
  };
  window.tcNativePage(!get('hotel').hidden?'hotel':get('atlas').hidden?'days':'atlas');
})();
