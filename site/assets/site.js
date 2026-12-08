(function(){
  var btn=document.querySelector('.menu-btn'), links=document.getElementById('site-links');
  btn.addEventListener('click',function(){
    var open=links.classList.toggle('open');
    btn.setAttribute('aria-expanded',open?'true':'false');
    btn.textContent=open?'Close':'Menu';
  });
  links.addEventListener('click',function(e){
    if(e.target.tagName==='A'&&links.classList.contains('open')){
      links.classList.remove('open');btn.setAttribute('aria-expanded','false');btn.textContent='Menu';
    }
  });
  if(!('IntersectionObserver' in window))return;
  var navLinks={};
  links.querySelectorAll('a[href^="#"]').forEach(function(a){navLinks[a.getAttribute('href').slice(1)]=a;});
  var io=new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      if(en.isIntersecting&&navLinks[en.target.id]){
        Object.keys(navLinks).forEach(function(k){navLinks[k].removeAttribute('aria-current');});
        navLinks[en.target.id].setAttribute('aria-current','true');
      }
    });
  },{rootMargin:'-45% 0px -50% 0px'});
  Object.keys(navLinks).forEach(function(id){var el=document.getElementById(id);if(el)io.observe(el);});
})();
// Drives the floor grid toward the viewer. The SVG is drawn static, so without
// JavaScript (or with reduced motion) the grid still shows, just standing still.
(function(){
  var svg=document.querySelector('.floor svg');
  if(!svg||!window.requestAnimationFrame)return;
  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  var rows=svg.querySelectorAll('.row'),V=110,T=0.2,H=200,PERIOD=3600,on=true,start=null;
  function frame(ts){
    if(start===null)start=ts;
    var p=((ts-start)%PERIOD)/PERIOD;
    for(var i=0;i<rows.length;i++){
      var d=1-(i-1+p)*T,y=(d>0.04?V/d-V:H+20).toFixed(2);
      rows[i].setAttribute('y1',y);rows[i].setAttribute('y2',y);
    }
    if(on)requestAnimationFrame(frame);
  }
  if('IntersectionObserver' in window){
    new IntersectionObserver(function(en){
      var vis=en[0].isIntersecting;
      if(vis&&!on){on=true;requestAnimationFrame(frame);}
      on=vis;
    }).observe(svg);
  }
  requestAnimationFrame(frame);
})();
