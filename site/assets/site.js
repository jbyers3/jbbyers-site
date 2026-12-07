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
