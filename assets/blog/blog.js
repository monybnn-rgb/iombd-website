/* IOMBD ব্লগ: ফিল্টার, সার্চ, "আরও লেখা", লিংক কপি ও মোবাইলের যোগাযোগ বাটন */
(function(){
  var R=document.documentElement,$=function(i){return document.getElementById(i)};
  var bn=function(n){return String(n).replace(/\d/g,function(d){return '০১২৩৪৫৬৭৮৯'[d]})};
  R.classList.add('bx-js');
  var fab=$('bxFab');
  if(fab)fab.addEventListener('click',function(){fab.setAttribute('aria-expanded',R.classList.toggle('bx-open'))});
  var cp=$('bxCopy');
  if(cp)cp.addEventListener('click',function(){
    var no=function(){cp.textContent='কপি করা যায়নি'};
    if(!navigator.clipboard)return no();
    navigator.clipboard.writeText(cp.dataset.url).then(function(){cp.textContent='কপি হয়েছে'},no);
  });
  var grid=$('bxGrid');if(!grid)return;
  var N=function(s){return s.normalize('NFC').toLowerCase()};
  var cards=[].slice.call(grid.querySelectorAll('.bx-c')),text=cards.map(function(c){return N(c.textContent+' '+c.dataset.k)});
  var PAGE=9,cat='',q='',n=PAGE,cta=$('bxCta'),chips=$('bxChips'),more=$('bxMore');
  function draw(){
    var all=!cat&&!q,shown=0,total=0;
    cards.forEach(function(c,i){
      var ok=all?!c.dataset.feat:(!cat||c.dataset.c===cat)&&text[i].indexOf(N(q))>-1;
      if(ok)total++;
      c.hidden=!(ok&&shown<n);if(!c.hidden)shown++;
    });
    $('bxFeat').hidden=!all;cta.hidden=!all;$('bxNone').hidden=total>0;
    more.parentNode.hidden=total<=shown;more.textContent='আরও '+bn(total-shown)+'টি লেখা দেখুন';
    [].forEach.call(chips.children,function(b){b.setAttribute('aria-pressed',b.dataset.c===cat)});
  }
  chips.addEventListener('click',function(e){var b=e.target.closest('button');if(b){cat=b.dataset.c;n=PAGE;draw()}});
  $('bxQ').addEventListener('input',function(e){q=e.target.value.trim();n=PAGE;draw()});
  more.addEventListener('click',function(){n=1e3;draw()});
  draw();
})();
