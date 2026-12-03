/* Shared learning-app runtime utilities. App runtimes remain responsible for content/modules. */
(function(){
  const api = window.LearningAppShared = window.LearningAppShared || {};
  api.version = '1.0.0';
  api.readQuery = function(name, fallback){
    try { return new URLSearchParams(window.location.search).get(name) || fallback; } catch (_) { return fallback; }
  };
  api.setDocumentTitle = function(appName, context){
    document.title = context ? `${appName} — ${context}` : appName;
  };
  api.toggle = function(element, expanded){
    if (!element) return;
    element.hidden = !expanded;
    element.setAttribute('aria-hidden', String(!expanded));
  };
  api.prefersReducedMotion = function(){
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  };
  api.registerUpdate = function(update){
    if(!update?.id||!update.title||!update.copy)return;
    window.STUDY_APP_UPDATES=window.STUDY_APP_UPDATES||[];
    const existing=window.STUDY_APP_UPDATES.find(item=>item.id===update.id);if(existing)Object.assign(existing,update);else window.STUDY_APP_UPDATES.push(update);
    api.refreshUpdates?.();
  };

  // Product updates, reusable mini-tours, and the learner's cross-module review set.
  api.installStudyTools = function(){
    if (document.documentElement.dataset.studyToolsInstalled) return;
    document.documentElement.dataset.studyToolsInstalled = 'true';
    const appId = document.body.dataset.appId || 'learning-app';
    const key = `learning_study_tools_${appId}_v1`;
    const read = () => { try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch (_) { return {}; } };
    const save = (data) => { try { localStorage.setItem(key, JSON.stringify(data)); } catch (_) {} };
    let data = read(); data.saved = Array.isArray(data.saved) ? data.saved : []; data.seen = data.seen || {}; data.read = data.read || data.seen || {}; data.dismissed = data.dismissed || {}; let noticeView='unread';
    data.updates = Array.isArray(data.updates) ? data.updates : [];
    // Re-register the refreshed Test 2 notice instead of retaining its retired copy on this device.
    if (appId === 'claro') data.updates = data.updates.filter(n => n.id !== 'claro-test2-review-2026-09');
    const notices = [
      { id:'v2-app-tour', title:'Take a quick app tour', copy:'See where modules, practice, progress, and settings live. You can replay this tour any time.', tour:'app', createdAt:1 },
      { id:'share-selected-modules-20260927', title:'Share a custom module set', copy:'Choose the modules you want, then use Share selected modules to copy a link that opens with that same selection.', action:'share-modules', createdAt:Date.parse('2026-09-27T00:00:00Z') }
    ];
    // App teams can register future releases from app.js without changing this shared UI.
    (window.STUDY_APP_UPDATES || []).filter(n=>!n.app||n.app===appId||n.app==='all').forEach(n=>{const saved=data.updates.find(x=>x.id===n.id);if(!saved)data.updates.push({...n,createdAt:n.createdAt||Date.now()});else Object.assign(saved,n,{createdAt:saved.createdAt||n.createdAt||Date.now()});});
    const bell = document.createElement('button'); bell.className='study-notification-button'; bell.type='button'; bell.setAttribute('aria-label','Notifications'); bell.setAttribute('aria-expanded','false'); bell.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><i aria-hidden="true"></i>';
    const headerActions=document.querySelector('.top-actions,.header-actions');
    if(headerActions) headerActions.append(bell); else document.querySelector('.brand')?.append(bell);
    const panel=document.createElement('section'); panel.className='study-notification-panel'; panel.hidden=true; panel.setAttribute('aria-label','App updates');
    panel.innerHTML=`<header><strong>Notifications</strong><button type="button" aria-label="Close">×</button></header><nav class="study-notice-tabs"><button type="button" data-view="unread" aria-selected="true">Unread</button><button type="button" data-view="all" aria-selected="false">All</button><button type="button" data-view="history" aria-selected="false">History</button></nav><div class="study-notice-list"></div><button type="button" class="study-tour-open">Take the app tour</button>`;
    document.body.append(panel);
    const settingsHeader=document.querySelector('#settingsOverlay .modal-header,#settingsOverlay .modal-head,#settingsOverlay .modal-heading,#settingsOverlay [class*="modal-header"]');
    const settingsTools=document.createElement('div');settingsTools.className='study-settings-tools';settingsTools.innerHTML='<button type="button">My Review</button><button type="button">Feature guides</button>';if(settingsHeader)settingsHeader.append(settingsTools);else panel.append(settingsTools);
    const releaseBackdrop=document.createElement('div');releaseBackdrop.className='study-release-backdrop';releaseBackdrop.hidden=true;releaseBackdrop.innerHTML='<section class="study-release-dialog" role="dialog" aria-modal="true" aria-labelledby="claroReleaseTitle"><button type="button" class="study-release-close" aria-label="Close update">×</button><small>CLARO 2.0 · RELEASE NOTES</small><h2 id="claroReleaseTitle">A clearer place to learn Spanish</h2><ul><li><strong>Pick your class:</strong> Choose Spanish 1A, Spanish 1B, or Spanish 2 Honors. Your Spanish 1 progress moves to 1B; Spanish 2 Honors progress stays with that class.</li><li><strong>A more useful Home:</strong> Continue practice, see class progress and recent sessions, find class topics, and open the resource Library.</li><li><strong>One module, several ways to study:</strong> Reusable content supports Flashcards, Type It, Multiple Choice, or Mix. Major modules offer Easy and Hard challenge settings.</li><li><strong>Modules and Settings are separate:</strong> Choose class topics in Modules. Personalize the home layout, colors, progress display, and study defaults in Settings.</li><li><strong>Request class content:</strong> Students can request a module for their selected class. The assigned teacher reviews student requests first; approved requests follow the Requested → In Review → Approved → Created → Tested → Published workflow. Teachers can request individual modules or send curriculum in bulk.</li><li><strong>Class-scoped teacher and admin dashboards:</strong> Teachers see their assigned classes, requests, modules, and notifications. Admins manage class access and the module workflow.</li><li><strong>Notifications and help:</strong> Read, dismiss, or revisit notices in History. Replay the six-step tour any time. Send Feedback as a feature request, module request, or bug report.</li><li><strong>Student privacy:</strong> No student account is needed; progress stays in this browser. First name and email are optional on a module request.</li><li><strong>Claro is simpler:</strong> Premium and Moderator access paths have been removed from Claro.</li></ul></section>';document.body.append(releaseBackdrop);releaseBackdrop.addEventListener('click',e=>{if(e.target===releaseBackdrop||e.target.closest('.study-release-close'))releaseBackdrop.hidden=true;});releaseBackdrop.addEventListener('keydown',e=>{if(e.key==='Escape')releaseBackdrop.hidden=true;});
    const guide=document.createElement('div'); guide.className='study-guide-backdrop'; guide.hidden=true; guide.innerHTML='<section class="study-guide" role="dialog" aria-modal="true" aria-labelledby="studyGuideTitle"><button class="study-guide-close" aria-label="Close guide">×</button><small class="study-guide-step"></small><h2 id="studyGuideTitle"></h2><p></p><footer><button class="study-guide-skip">Skip tour</button><button class="study-guide-next">Next</button></footer></section>'; document.body.append(guide);
    let tourSteps=[], tourIndex=0;
    const isClaro=appId==='claro';
    const selectors={class:'#classSwitcherButton',modules:'#claroModulesPane,#moduleSettingsSection',settings:'#claroSettingsPane',home:'#homeCard,.home-card',practice:'#enterPracticeBtn',notifications:'.study-notification-button',review:'.study-question-star',test2:'#test2ReviewModuleRow'};
    let lastFocusedNode=null;
    const focusFeature=(target)=>{
      if(lastFocusedNode)lastFocusedNode.classList.remove('study-guide-focus');
      const app=window.SpanishPracticeApp;
      const settingsOverlay=app?.$?.settingsOverlay;
      const closeSettings=()=>{if(settingsOverlay&&!settingsOverlay.hidden)app.closeModal?.(settingsOverlay);};
      const selectSettingsPane=(pane)=>{app?.openSettings?.();document.querySelector(`.claro-settings-tabs [data-pane="${pane}"]`)?.click();};
      if(isClaro){
        if(target==='modules'||target==='settings'){selectSettingsPane(target);}
        else if(target==='home'||target==='class'||target==='practice'||target==='notifications')closeSettings();
        if(target==='test2'&&app?.currentLevel!=='spanish2')app?.setLevel?.('spanish2');
      }else if(target==='test2'&&app?.currentLevel!=='spanish2')app?.setLevel?.('spanish2');
      if(!isClaro&&(target==='modules'||target==='settings'||target==='test2')){app?.openSettings?.();if(target==='settings')setTimeout(()=>document.querySelector('#claroSettingsPane')&&(document.querySelector('.claro-settings-tabs [data-pane="settings"]')?.click()),0);}
      const node=document.querySelector(selectors[target]);lastFocusedNode=node||null;if(!node)return;
      if(!node.hasAttribute('tabindex')&&!/^(BUTTON|INPUT|A|SELECT|TEXTAREA)$/.test(node.tagName))node.tabIndex=-1;
      node.scrollIntoView({behavior:'smooth',block:'center'});node.classList.add('study-guide-focus');node.focus?.({preventScroll:true});
    };
    const claroTourSteps=[['Start at Home','Your class, next study step, progress, and recent practice live here.','home'],['Choose your class','Switch between Spanish 1A, Spanish 1B, and Spanish 2 Honors at any time.','class'],['Choose what to study','Open Modules to turn class topics on or off, request a module, or share a study set.','modules'],['Set your preferences','Settings controls your default study mode, difficulty, home layout, colors, and progress display.','settings'],['Study your way','Start a session to choose Flashcards, Type It, Multiple Choice, or Mix. Easy and Hard adjust the challenge.','practice'],['Keep track','Notifications holds class updates, past notices, and the tour whenever you want to replay it.','notifications']];
    const tour=(kind)=>{
      tourSteps=Array.isArray(kind)?kind.map(s=>[s.title,s.copy,s.target]):kind==='review'?[['Mark a question','Below Submit and Next, tap ☆ Mark for review. The button stays available before and after your answer.','review'],['Find your collection','Open Modules. Use My Review in Settings to view or remove saved questions.','modules'],['Practice the set','From My Review, choose Start review to practice your selected questions.','modules']]:kind==='test2'?[['Find Test 2 Review','Open Spanish 2 Honors Modules and choose Test 2 Review.','test2'],['Practice the forms','The module mixes regular past tense forms, irregular preterites, and time-word clues.','test2'],['Work through the story','Each prompt covers a few boxes. Choose a form and read why it fits.','practice']]:isClaro?claroTourSteps:[['Start at Home','Your class, next study step, progress, and recent practice live together here.','home'],['Choose your class','Use the class picker to switch between your classes.','class'],['Make it yours','Open Modules to choose topics, then Settings to choose your preferences.','modules'],['Study your way','Choose a practice activity and difficulty for this session.','practice'],['Keep track','Open Notifications to read updates and replay this tour.','notifications']];
      tourIndex=0;if(isClaro){panel.hidden=true;bell.setAttribute('aria-expanded','false');}
      if(kind==='app')window.SpanishPracticeApp?.closeModal?.(window.SpanishPracticeApp.$?.settingsOverlay);
      showStep();
    };
    const showStep=()=>{const [title,copy,target]=tourSteps[tourIndex];guide.querySelector('h2').textContent=title;guide.querySelector('p').textContent=copy;guide.querySelector('.study-guide-step').textContent=`Step ${tourIndex+1} of ${tourSteps.length}`;guide.querySelector('.study-guide-next').textContent=tourIndex===tourSteps.length-1?'Done':'Next';guide.querySelector('.study-guide-next').dataset.target=target;guide.hidden=false;if(isClaro)focusFeature(target);guide.querySelector('.study-guide-next').focus();};
    const guideFinish=()=>{guide.hidden=true;if(lastFocusedNode)lastFocusedNode.classList.remove('study-guide-focus');lastFocusedNode=null;if(isClaro)window.SpanishPracticeApp?.closeModal?.(window.SpanishPracticeApp.$?.settingsOverlay);if(guideNotice){data.read[guideNotice]=true;data.seen[guideNotice]=true;save(data);guideNotice=null;updateBell();}};let guideNotice=null;
    guide.querySelector('.study-guide-next').onclick=()=>{if(!isClaro){const target=guide.querySelector('.study-guide-next').dataset.target;if(target==='modules')document.querySelector('#settingsBtn')?.click();else if(target==='settings')document.querySelector('#studentSettingsBtn')?.click();else if(target==='class')document.querySelector('#classSwitcherButton')?.focus();else if(target==='notifications')bell.focus();else if(target==='practice'&&!document.body.classList.contains('practice-mode'))document.querySelector('#enterPracticeBtn')?.focus();else focusFeature(target);}if(++tourIndex>=tourSteps.length)guideFinish();else showStep();};guide.querySelector('.study-guide-skip').onclick=guide.querySelector('.study-guide-close').onclick=guideFinish;
    guide.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();guideFinish();return;}if(e.key==='Tab'){const controls=[...guide.querySelectorAll('button:not([disabled])')],first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
    const allNotices=()=>{const cls=window.SpanishPracticeApp?.currentClass||'spanish1b';const rows=[...new Map([...notices,...data.updates].filter(n=>n.id!=='vertex-geometry-3-5-2026-09').map(n=>[n.id,n])).values()].filter(n=>n.id==='claro-2-release-2026-11'||!n.id.startsWith('claro-')||!n.classId||n.classId===cls);return rows.sort((a,b)=>(a.id==='claro-2-release-2026-11'?-1:b.id==='claro-2-release-2026-11'?1:(b.createdAt||0)-(a.createdAt||0)));};
    const render=()=>{ const list=panel.querySelector('.study-notice-list'); list.replaceChildren(); const notices=allNotices().filter(n=>noticeView==='unread'?(!data.read[n.id]&&!data.dismissed[n.id]):noticeView==='history'?!!data.dismissed[n.id]:true);if(!notices.length){const empty=document.createElement('p');empty.className='study-notice-empty';empty.textContent=noticeView==='unread'?'You’re all caught up.':'No notifications here yet.';list.append(empty);}notices.forEach(n=>{const row=document.createElement('article'),title=document.createElement('strong'),copy=document.createElement('p'),actions=document.createElement('div'),button=document.createElement('button'),dismiss=document.createElement('button');row.classList.toggle('is-read',!!data.read[n.id]);title.textContent=n.title;copy.textContent=n.copy;actions.className='study-notice-actions';button.type='button';button.textContent=n.action==='claro-2-release'?'See what changed':n.action==='vertex-theorems'?'Open theorem practice':n.action==='vertex-test2-review'?'Enable Test 2 practice':n.action==='share-modules'?'Open module settings':n.tour==='app'?'Take tour':'Show me';button.onclick=()=>{data.read[n.id]=true;data.seen[n.id]=true;save(data);render();updateBell();if(n.action==='claro-2-release'){releaseBackdrop.hidden=false;return;}if(n.action==='vertex-theorems'){panel.hidden=true;bell.setAttribute('aria-expanded','false');document.querySelector('#settingsBtn,#homeSettingsBtn')?.click();setTimeout(()=>{const input=document.querySelector('[data-geometry-module="geometry-reference"]');if(input&&!input.checked){input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));}input?.closest('details.module-group')&&(input.closest('details.module-group').open=true);input?.closest('.toggle')?.scrollIntoView({behavior:'smooth',block:'center'});},180);return;}if(n.action==='vertex-test2-review'){panel.hidden=true;bell.setAttribute('aria-expanded','false');document.querySelector('#settingsBtn,#homeSettingsBtn')?.click();setTimeout(()=>{const input=document.querySelector('[data-geometry-module="geometry-review-2"]');if(input&&!input.checked){input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));}input?.closest('details.module-group')&&(input.closest('details.module-group').open=true);input?.closest('.toggle')?.scrollIntoView({behavior:'smooth',block:'center'});},180);return;}if(n.action==='share-modules'){panel.hidden=true;bell.setAttribute('aria-expanded','false');document.querySelector('#settingsBtn,#homeSettingsBtn')?.click();return;}guideNotice=n.id;tour(n.tourSteps||n.tour||'app');};dismiss.type='button';dismiss.className='study-notice-dismiss';dismiss.textContent=data.dismissed[n.id]?'Restore':'Dismiss';dismiss.onclick=(event)=>{event.stopPropagation();if(data.dismissed[n.id])delete data.dismissed[n.id];else data.dismissed[n.id]=true;save(data);render();updateBell();};const mark=document.createElement('button');mark.type='button';mark.className='study-notice-read';mark.textContent=data.read[n.id]?'Read':'Mark read';mark.disabled=!!data.read[n.id];mark.onclick=()=>{data.read[n.id]=true;data.seen[n.id]=true;save(data);render();updateBell();};actions.append(button,mark,dismiss);row.append(title,copy,actions);list.append(row);});};
    const updateBell=()=>bell.classList.toggle('has-unread',allNotices().some(n=>!data.read[n.id]&&!data.dismissed[n.id]));
    panel.querySelectorAll('.study-notice-tabs button').forEach(tab=>tab.onclick=()=>{noticeView=tab.dataset.view;panel.querySelectorAll('.study-notice-tabs button').forEach(x=>x.setAttribute('aria-selected',String(x===tab)));render();});
    document.querySelectorAll('#classSwitcherMenu [data-class]').forEach(button=>button.addEventListener('click',()=>setTimeout(()=>{render();updateBell();},0)));
    api.refreshUpdates=()=>{let changed=false;(window.STUDY_APP_UPDATES||[]).filter(n=>!n.app||n.app===appId||n.app==='all').forEach(n=>{const saved=data.updates.find(x=>x.id===n.id);if(!saved){data.updates.push({...n,createdAt:n.createdAt||Date.now()});changed=true;}else if(!saved.createdAt||saved.classId!==n.classId){Object.assign(saved,n,{createdAt:saved.createdAt||n.createdAt||Date.now()});changed=true;}});if(changed)save(data);render();updateBell();};
    window.LearningStudyTools=window.LearningStudyTools||{};
    window.LearningStudyTools.addNotification=(notice)=>{if(!notice?.id||!notice.title)return;const saved=data.updates.find(x=>x.id===notice.id);if(saved)Object.assign(saved,notice);else data.updates.push({...notice,createdAt:notice.createdAt||Date.now()});save(data);render();updateBell();};
    bell.onclick=()=>{panel.hidden=!panel.hidden;bell.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)render();};
    document.addEventListener('click',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!bell.contains(e.target)){panel.hidden=true;bell.setAttribute('aria-expanded','false');}});
    panel.querySelector('header button').onclick=()=>{panel.hidden=true;bell.setAttribute('aria-expanded','false');}; panel.querySelector('.study-tour-open').onclick=()=>tour('app');
    const review=document.createElement('section');review.className='study-review-manager';review.hidden=true;review.innerHTML='<header><strong>My Review</strong><button type="button" aria-label="Close My Review">×</button></header><p class="study-review-empty">Save a question during practice to add it to this collection.</p><div class="study-review-list"></div><button type="button" class="study-review-start">Start selected review</button>';const reviewPanel=document.createElement('div');reviewPanel.className='study-review-backdrop';reviewPanel.hidden=true;reviewPanel.append(review);document.body.append(reviewPanel);reviewPanel.addEventListener('click',e=>{if(e.target===reviewPanel){reviewPanel.hidden=true;review.hidden=true;}});
    const openReviewManager=()=>{renderReview();reviewPanel.hidden=false;review.hidden=false;};settingsTools.children[0].onclick=()=>openReviewManager();
    const guides=document.createElement('section');guides.className='study-guides-panel';guides.hidden=true;guides.innerHTML='<header><strong>Guides</strong><button type="button" aria-label="Close guides">×</button></header><p>Replay a quick tour of the app or a specific feature.</p><div class="study-guides-list"></div>';const guidesBackdrop=document.createElement('div');guidesBackdrop.className='study-review-backdrop';guidesBackdrop.hidden=true;guidesBackdrop.append(guides);document.body.append(guidesBackdrop);
    const openGuides=()=>{const list=guides.querySelector('.study-guides-list');list.replaceChildren();allNotices().forEach(n=>{const b=document.createElement('button');b.type='button';b.className='study-guide-choice';b.innerHTML=`<strong></strong><span></span>`;b.querySelector('strong').textContent=n.title;b.querySelector('span').textContent=n.copy;b.onclick=()=>{guidesBackdrop.hidden=true;guides.hidden=true;guideNotice=n.id;tour(n.tourSteps||n.tour||'app');};list.append(b);});guidesBackdrop.hidden=false;guides.hidden=false;};
    settingsTools.children[1].onclick=openGuides;guides.querySelector('header button').onclick=()=>{guidesBackdrop.hidden=true;guides.hidden=true;};guidesBackdrop.addEventListener('click',e=>{if(e.target===guidesBackdrop){guidesBackdrop.hidden=true;guides.hidden=true;}});panel.querySelector('.study-tour-open').onclick=()=>{panel.hidden=true;guideNotice='v2-app-tour';tour('app');};
    window.LearningStudyTools=window.LearningStudyTools||{};window.LearningStudyTools.openReview=openReviewManager;window.LearningStudyTools.tour=tour;
    const renderReview=()=>{const list=review.querySelector('.study-review-list');list.replaceChildren();review.querySelector('.study-review-empty').hidden=!!data.saved.length;data.saved.forEach((q,i)=>{const row=document.createElement('div'),check=document.createElement('input'),span=document.createElement('span'),name=document.createElement('span'),small=document.createElement('small'),remove=document.createElement('button');row.className='study-review-item';check.type='checkbox';check.checked=q.selected!==false;check.setAttribute('aria-label','Include question in review');check.onchange=()=>{q.selected=check.checked;save(data);renderReview();};name.textContent=q.prompt||'Saved question';small.textContent=q.moduleName||q.module||'';span.append(name,small);remove.type='button';remove.setAttribute('aria-label','Remove saved question');remove.textContent='×';remove.onclick=()=>{data.saved.splice(i,1);save(data);renderReview();};row.append(check,span,remove);list.append(row);});review.querySelector('.study-review-start').disabled=!data.saved.some(q=>q.selected!==false);};
    review.querySelector('header button').onclick=()=>{reviewPanel.hidden=true;review.hidden=true;};
    render();renderReview();updateBell();
    const addQuestion=(q)=>{if(!q)return;const id=`${q.module||''}:${q.id||q.prompt||''}`;if(data.saved.some(x=>x.key===id))return;const prompt=q.prompt?new DOMParser().parseFromString(q.prompt,'text/html').body.textContent.trim():q.en||q.question||q.expectedDisplay||q.sp||(q.number!=null?`Number ${q.number}`:'Question');data.saved.push({key:id,qid:q.id,module:q.module,moduleName:document.querySelector('#activeModuleLabel')?.textContent||q.module,prompt,answer:q.expectedDisplay||q.sp||q.answer||'',number:q.number,mode:q.mode,options:q.options,correctIndex:q.correctIndex,acceptable:[...(q.acceptable||[])],explanation:q.explanation,selected:true});save(data);syncStar(q);renderReview();};
    const star=document.createElement('button');star.type='button';star.className='study-question-star';star.textContent='☆ Mark for review';star.setAttribute('aria-label','Mark this question for review');star.onclick=()=>{const app=window.SpanishPracticeApp;if(!app?.currentQuestion)return;addQuestion(app.currentQuestion);};
    const previousStar=document.createElement('button');previousStar.type='button';previousStar.className='study-question-previous-star';previousStar.textContent='☆ Mark previous question';previousStar.setAttribute('aria-label','Mark the previous question for review');previousStar.hidden=true;
    previousStar.onclick=()=>{if(window.__studyPreviousQuestion)addQuestion(window.__studyPreviousQuestion);};
    const starRow=document.createElement('div');starRow.className='study-review-question-action';starRow.append(star,previousStar);
    const mount=()=>{const actions=document.querySelector('#mainCard .actions,#submitBtn')?.closest('.actions');if(actions){actions.insertAdjacentElement('afterend',starRow);} };
    const isSaved=(q)=>!!q&&data.saved.some(x=>x.key===`${q.module||''}:${q.id||q.prompt||''}`);
    const syncStar=(q)=>{const saved=isSaved(q);star.hidden=!q;star.disabled=saved;star.textContent=saved?'✓ Added to My Review':'☆ Mark for review';star.setAttribute('aria-label',saved?'Question is in My Review':'Mark this question for review');const previous=window.__studyPreviousQuestion;const previousSaved=isSaved(previous);previousStar.hidden=!previous;previousStar.disabled=previousSaved;previousStar.textContent=previousSaved?'✓ Previous added to My Review':'☆ Mark previous question';previousStar.setAttribute('aria-label',previousSaved?'Previous question is in My Review':'Mark the previous question for review');};
    const timer=setInterval(()=>{const app=window.SpanishPracticeApp;if(!app)return;clearInterval(timer);window.__studyPreviousQuestion=null;mount();syncStar(app.currentQuestion);const orig=app.renderQuestion?.bind(app);if(orig)app.renderQuestion=(q,o)=>{const out=orig(q,o);mount();syncStar(q);return out;};const origNext=app.nextQuestion?.bind(app);if(origNext)app.nextQuestion=function(...args){const before=this.currentQuestion;const result=origNext(...args);if(this.currentQuestion&&this.currentQuestion!==before)window.__studyPreviousQuestion=before||null;syncStar(this.currentQuestion);return result;};setInterval(()=>syncStar(app.currentQuestion),200);review.querySelector('.study-review-start').onclick=()=>{const selected=data.saved.filter(q=>q.selected!==false);if(!selected.length)return;review.hidden=true;const app=window.SpanishPracticeApp;if(!app)return;app.__reviewQueue=[...selected];app.__reviewLast=false;if(!app.__baseNextQuestion)app.__baseNextQuestion=app.nextQuestion.bind(app);app.__reviewNext=app.__baseNextQuestion;app.nextQuestion=function(opts={}){if(this.__reviewLast){if(this.currentQuestion&&!this.canAdvanceFromCurrentQuestion())return this.__reviewNext(opts);this.__reviewLast=false;this.__reviewQueue=null;this.finishPracticeSession();this.showBanner?.('My Review session complete.');return;}if(this.__reviewQueue?.length){const item=this.__reviewQueue.shift();if(!this.__reviewQueue.length)this.__reviewLast=true;const q={...item,id:item.qid||item.key,module:item.module,mode:item.mode||(item.module==='numbers'?'numbers':'text'),prompt:item.prompt,expectedDisplay:item.answer,number:item.number,sp:item.answer,acceptable:new Set(item.acceptable||[]),options:item.options,correctIndex:item.correctIndex,explanation:item.explanation};this.currentQuestion=q;this.currentNumber=q.number??this.currentNumber;this.answered=false;this.sessionQuestionRecorded=false;this.prepareAnswerTarget?.(q);this.updateActiveModuleChip?.(q.module);this.renderQuestion(q);return;}this.__reviewQueue=null;this.__reviewNext(opts);};if(document.body.classList.contains('home-mode')){app.$.homeCard.style.display='none';app.$.mainCard.style.display='block';document.body.classList.remove('home-mode');document.body.classList.add('practice-mode');app.startPracticeSession();app.currentQuestion=null;app.nextQuestion();}else {app.currentQuestion=null;app.nextQuestion();}};},50);
  };

  // Small, shared product prompts. These are intentionally cookie-backed and
  // dismissible so they do not interrupt practice or repeat on every visit.
  api.installExperiencePrompts = function(){
    if (document.documentElement.dataset.experiencePromptsInstalled) return;
    document.documentElement.dataset.experiencePromptsInstalled = 'true';
    const appId = document.body.dataset.appId || 'learning-app';
    const appName = document.getElementById('brandName')?.textContent?.trim() || document.title.split('—')[0].trim() || 'this app';
    const cookieName = `learning_prompt_${appName.toLowerCase().replace(/[^a-z0-9]+/g,'_')}${appId==='claro'?'_v2':''}`;
    const hasCookie = (name) => document.cookie.split('; ').some((part) => part.startsWith(`${name}=`));
    const setCookie = (name) => { document.cookie = `${name}=1; max-age=31536000; path=/; SameSite=Lax`; };
    const show = (kind, title, copy, primaryLabel, onPrimary) => {
      document.querySelector('.shared-prompt')?.remove();
      const prompt = document.createElement('aside');
      prompt.className = `shared-prompt shared-prompt-${kind}${appId==='claro'?' claro-welcome-prompt':''}`;
      prompt.setAttribute('role',appId==='claro'?'status':'dialog');
      prompt.setAttribute(appId==='claro'?'aria-live':'aria-label',appId==='claro'?'polite':title);
      prompt.innerHTML = appId==='claro'
        ? `<div class="claro-welcome-copy"><span class="claro-welcome-mark" aria-hidden="true">C</span><div><strong>${title}</strong><p>Need a hand? Send a quick note to help improve Claro.</p></div></div><div class="shared-prompt-actions"><button type="button" class="shared-prompt-primary">Share feedback</button><button type="button" class="shared-prompt-dismiss" aria-label="Dismiss welcome message">×</button></div>`
        : `<div><strong>${title}</strong><p>${copy}</p></div><div class="shared-prompt-actions"><button type="button" class="shared-prompt-primary">${primaryLabel}</button><button type="button" class="shared-prompt-dismiss" aria-label="Dismiss">Not now</button></div>`;
      document.body.appendChild(prompt);
      prompt.querySelector('.shared-prompt-primary').addEventListener('click', () => { onPrimary?.(); prompt.remove(); });
      prompt.querySelector('.shared-prompt-dismiss').addEventListener('click', () => { prompt.remove(); if (kind === 'feedback') setCookie(cookieName); });
      if (!api.prefersReducedMotion()) requestAnimationFrame(() => prompt.classList.add('is-visible'));
      else prompt.classList.add('is-visible');
    };
    const openFeedback = () => {
      const app = window.SpanishPracticeApp || window.VertexApp;
      if (typeof app?.openFeedback === 'function') app.openFeedback();
      else document.getElementById('feedbackBtn')?.click();
      setCookie(cookieName);
    };
    const showFeedbackPrompt = () => {
      const firstRun = document.getElementById('firstRunOverlay');
      if (firstRun && firstRun.style.display === 'flex') {
        window.setTimeout(showFeedbackPrompt, 800);
        return;
      }
      if(appId==='claro'&&!document.body.classList.contains('home-mode')){window.setTimeout(showFeedbackPrompt,800);return;}
      if (!hasCookie(cookieName)) show('feedback', `Welcome to ${appName}`, 'If you spot a glitch or have an idea, a quick note helps us improve the learning experience.', 'Leave feedback', openFeedback);
    };
    window.setTimeout(showFeedbackPrompt, 1400);
  };
  document.addEventListener('DOMContentLoaded', () => { api.installExperiencePrompts(); api.installStudyTools(); });
})();
