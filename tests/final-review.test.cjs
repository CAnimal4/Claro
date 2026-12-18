const fs=require('fs'),vm=require('vm'),assert=require('assert');
let src=fs.readFileSync(require('path').join(__dirname,'..','app.js'),'utf8').replace('  // Expose for debugging','  window.__test={FINAL_BANKS,FINAL_SOL_POOL,FINAL_NAMES,FINAL_MIX_TOPICS,finalNormalize,finalQuestion,finalPickItem,recordFinalProgress,sanitizeState,saveState,getState,defaultState,App,serializeFinalStudy,restoreFinalStudy};\n  // Expose for debugging');
const window={addEventListener(){},location:{search:''}}; const document={}; const storage=new Map(); const localStorage={getItem(k){return storage.get(k)??null},setItem(k,v){storage.set(k,String(v))},removeItem(k){storage.delete(k)}}; vm.runInNewContext(src,{window,document,localStorage,console,setTimeout,clearTimeout,URLSearchParams,URL,Intl,Math});
const {FINAL_BANKS:b,FINAL_SOL_POOL:sol,finalQuestion,defaultState}=window.__test;
assert.equal(sol.length,57); assert.equal(b.final_reflexive.length,25); assert.equal(b.final_special_verbs.length,50); assert.equal(b.final_irregular.length,60); assert.equal(b.final_activities.length,220);
for(const [key,items] of Object.entries(b)) {assert(items.length>0,key);assert(items.every(x=>x.id&&x.prompt&&x.answer),key); assert.equal(new Set(items.map(x=>x.id)).size,items.length,key+' duplicate ids'); }
const app={state:defaultState(),recentByModule:{}};
for(const key of Object.keys(b)){const q=finalQuestion(app,key); assert(q&&q.finalAnswers.length&&q.options.length>1,key); assert.equal(q.options[q.correctIndex],q.expectedDisplay,key);}
const p=b.final_special_verbs.find(x=>x.id==='final-special-vestirse-0-present progressive'); assert.equal(p.answer,'me estoy vistiendo'); assert(p.variants.includes('estoy vistiéndome'));
const t=b.final_special_verbs.find(x=>x.id==='final-special-dormirse-2-preterite'); assert.equal(t.answer,'se durmió');
console.log('PASS: coverage, unique IDs, question generation, options, progressive variants and irregular forms');
const App=window.__test.App;
function gradeFeedback(item,input){
 let feedback=''; const q={module:item.module||'final_test',id:item.id,mode:'text',expectedDisplay:item.answer||item.expectedDisplay,acceptable:item.acceptable||new Set(item.answer?[item.answer]:[]),finalAnswers:item.variants?[item.answer,...item.variants]:null,subjects:item.subjects||[],allowArticleDrop:item.allowArticleDrop,accentSensitive:item.accentSensitive};
 const ctx={currentQuestion:q,$:{answerInput:{value:input},nextQBtn:{disabled:true}},answered:false,setFeedback(t){feedback=t},bumpStats(){},adjustItemScore(){},recordSessionAnswer(){},saveSoon(){},accentNoteIfNeeded(){return ''},recordAnswerVariant(){},updateReviewButton(){},updatePerfectMastery(){},nextQuestion(){}};
 App.submitAnswer.call(ctx); return feedback;
}
function grade(item,input){ return gradeFeedback(item,input).includes('✅'); }
const dressed=b.final_special_verbs.find(x=>x.id==='final-special-vestirse-0-present progressive');
assert(grade(dressed,'me estoy vistiendo')); assert(grade(dressed,'estoy vistiendome')); assert(!grade(dressed,'estoy vistiendo')); assert(!grade(dressed,'te estoy vistiendo')); assert(grade(dressed,'yo me estoy vistiendo')); assert(!grade(dressed,'ella me estoy vistiendo'));
// Special-meaning prompts cue the semantic contrast without naming the tense.
const specialMeanings=b.final_meaning_words;
assert.equal(specialMeanings.length,10);
for(const item of specialMeanings) assert(!/\b(imperfect|preterite)\b/i.test(item.sourceEnglish),`${item.id}: tense label gives away the choice`);
for(const [word,meaning] of [['sabía','ongoing knowledge'],['supe','when the answer became known'],['tenía','ongoing possession or state'],['tuve','completed event'],['podía','ongoing ability'],['pude','one attempt'],['quería','ongoing desire'],['quise','one attempt'],['no quise','a decision']]) assert(specialMeanings.find(x=>x.sourceSpanish===word)?.sourceEnglish.includes(meaning),word);
// Legacy adapted Final questions (including El Sol vocabulary) use the shared typed grader.
const embarrassed={id:'final-sol-source-shame',module:'final_sol_vocab',mode:'text',expectedDisplay:'tener vergüenza',acceptable:new Set(['tener vergüenza']),subjects:[]};
assert(grade(embarrassed,'tener verguenza'));
const accentGeneral={id:'final-special-accent',module:'final_meanings',mode:'text',expectedDisplay:'se avergonzó',acceptable:new Set(['se avergonzó']),subjects:[]};
assert(grade(accentGeneral,'se avergonzo'));
const enyeProtected={...embarrassed,expectedDisplay:'año',acceptable:new Set(['año'])}; assert(grade(enyeProtected,'ano'));
const actualShame=b.final_sol_vocab.find(x=>x.sourceSpanish==='tener vergüenza'); assert(actualShame && grade(actualShame,'tener verguenza'));
const daily=b.final_time.find(x=>x.prompt==='Translate into Spanish: every day.'); assert(grade(daily,'todos los dias')); assert(grade(daily,'cada dia')); assert(!grade(daily,'cada mes'));
const fifteen=b.final_time.find(x=>x.id==='final-time-reverse-12');
assert(grade(fifteen,'cuando tenia quince anos'));
assert(gradeFeedback(fifteen,'cuando tenia quince anos').includes('cuando tenía quince años'));
assert(!grade(fifteen,'cuando tenia catorce anos'));
const wash=b.final_reflexive.find(x=>x.sourceSpanish==='bañarse'); assert(grade(wash,'banarse'));
const child=b.final_time.find(x=>x.sourceSpanish==='cuando era un niño'); assert(grade(child,'cuando era una nina'));
assert(gradeFeedback(child,'cuando era una nina').includes('cuando era una niña'));
const bathConjugation={id:'test-bano',answer:'se bañó',variants:[],subjects:[],accentSensitive:true};
assert(grade(bathConjugation,'se bañó')); assert(grade(bathConjugation,'se banó')); assert(grade(bathConjugation,'se bano'));
const plainN={id:'test-n',answer:'ano',variants:[],subjects:[]}; assert(!grade(plainN,'año'));
for(const item of b.final_mixed.filter(x=>x.id===fifteen.id || x.id===wash.id)) assert(grade(item,item.answer.replaceAll('ñ','n')));
const month=b.final_time.find(x=>x.answer==='el mes pasado' && x.direct); assert(grade(month,'el mes pasado'));
const hablar=b.final_grammar.find(x=>x.answer==='habló'); assert(hablar.accentSensitive); assert(grade(hablar,'habló')); assert(grade(hablar,'hablo')); assert(gradeFeedback(hablar,'hablo').includes('habló'));
const bath=b.final_reflexive.find(x=>x.prompt==='bañarse'); assert.equal(window.__test.finalNormalize('bañarse'),'bañarse'); assert.notEqual(window.__test.finalNormalize('banarse'),'bañarse');
console.log('PASS: answer grading accepts alternatives and rejects omitted/wrong pronouns and wrong tense');

const monthOptional={...month,allowArticleDrop:'spanish'}; assert(grade(monthOptional,'mes pasado'));
const veces=b.final_time.find(x=>x.answer==='a veces' && x.direct); assert(!grade({...veces,allowArticleDrop:'spanish'},'veces'));
assert(!grade(dressed,'ella me estoy vistiendo'));
console.log('PASS: optional article handling preserves required prepositions and subject agreement');

const music=b.final_activities.find(x=>x.answer==='escuchó música'); assert(grade(music,'escuchó musica')); assert(grade(music,'escucho musica')); assert(gradeFeedback(music,'escucho musica').includes('escuchó música'));
console.log('PASS: accents are optional while the correct spelling is shown');

const photo=b.final_activities.find(x=>x.id==='final-activity-4-1'); assert(grade(photo,'tomó fotos')); assert(!grade(photo,'toma fotos'));
console.log('PASS: equivalent activity descriptions retain the requested tense');
const sourceGuadalupe=['la santa','patrona','la gente','basílica','desde','indio pobre','pobre indio','la colina','la misa','de repente','oler','una nube','parada','el sendero','ni qué decir','no tengas miedo','pedir','humilde','ve/vaya','di/dile','el obispo','edificar','contar','buen hombre','uno/un','primero/primer','tercero/tercer','malo/mal','grande/gran','confundido/a','supo/saber','el cura','morirse','siguiente','la bendición','coger','crecer','los pies','cuidar','la sorpresa','sólo/solamente','cactos/nopales','un ramo','su tilma','traer','prueba','le traigo','el retrato','el mismo sitio','una capilla','por encima/sobre','a plena vista'];
assert.equal(sourceGuadalupe.length,52); for(const term of sourceGuadalupe) assert(b.final_guadalupe.some(x=>x.sourceSpanish===term),term);
assert.equal(b.final_reflexive_context.filter(x=>x.id.startsWith('final-reflex-conjugation-')).length,125);
assert(b.final_mixed.some(x=>x.id.startsWith('final-sol-'))); assert(!b.final_mixed.some(x=>x.id.startsWith('final-grammar-')));
for(const key of Object.keys(b)){assert(Object.hasOwn(defaultState().settings.modulesEnabled,key),key+' missing setting');}
console.log('PASS: 52 Guadalupe source entries, 125 reflexive forms, mixed coverage and independent defaults');
const forms={saber:'supe supiste supo supimos supieron',poder:'pude pudiste pudo pudimos pudieron',ser:'fui fuiste fue fuimos fueron',ir:'fui fuiste fue fuimos fueron',decir:'dije dijiste dijo dijimos dijeron',hacer:'hice hiciste hizo hicimos hicieron',tener:'tuve tuviste tuvo tuvimos tuvieron',estar:'estuve estuviste estuvo estuvimos estuvieron',dar:'di diste dio dimos dieron',ver:'vi viste vio vimos vieron',poner:'puse pusiste puso pusimos pusieron',querer:'quise quisiste quiso quisimos quisieron'};
for(const [verb,expected] of Object.entries(forms)){const actual=b.final_irregular.filter(x=>x.id.startsWith(`final-irregular-${verb}-`)).map(x=>x.answer).join(' ');assert.equal(actual,expected,verb);}
const sourceSol=JSON.parse(fs.readFileSync(require('path').join(__dirname,'..','final-sol-source.json'),'utf8')); assert.equal(sourceSol.length,57);for(const [sp,en] of sourceSol)assert(sol.some(x=>x.sp===sp&&x.en===en),sp);
for(const key of Object.keys(b)){for(let i=0;i<20;i++){const q=finalQuestion(app,key);assert(q.options.length>=2,key);assert.equal(q.options[q.correctIndex],q.expectedDisplay,key);}}
console.log('PASS: marked irregular forms, Sol source consistency and repeated generation');

const {finalPickItem,FINAL_MIX_TOPICS}=window.__test;
const cycleApp={state:defaultState(),recentByModule:{},finalRecentIds:[],activeSession:{}};
const cycleIds=[];
for(let i=0;i<b.final_sol_vocab.length;i++){const {item}=finalPickItem(cycleApp,'final_sol_vocab');cycleIds.push(item.id);cycleApp.finalRecentIds.push(item.id);if(cycleApp.finalRecentIds.length>6)cycleApp.finalRecentIds.shift();}
assert.equal(new Set(cycleIds).size,b.final_sol_vocab.length,'focused vocabulary covers every card before mastered cards repeat');
const mixApp={state:defaultState(),recentByModule:{},finalRecentIds:[],activeSession:{}};
for(let i=0;i<1300;i++) assert(finalPickItem(mixApp,'final_mixed'));
for(const topic of FINAL_MIX_TOPICS){const count=mixApp.activeSession.finalStudy.topicCounts[topic.key]||0;assert(Math.abs(count-topic.weight*13)<=2,`${topic.key} got ${count}`);}
assert(!mixApp.activeSession.finalStudy.topicCounts.grammar);
mixApp.state.settings.modulesEnabled.final_grammar=true;
for(let i=0;i<300;i++) finalPickItem(mixApp,'final_mixed');
assert(mixApp.activeSession.finalStudy.topicCounts.grammar>0,'optional grammar is included when enabled');
b.final_test_scheduler=[{id:'wrong'},{id:'new'},{id:'mastered'}];
const priorityApp={state:defaultState(),recentByModule:{}}; priorityApp.state.userStats={wrong:{attempts:1,correct:0},mastered:{attempts:4,correct:4}}; priorityApp.state.itemScores={wrong:1,mastered:5};
for(let i=0;i<100;i++) assert.equal(finalPickItem(priorityApp,'final_test_scheduler').item.id,'wrong','legacy missed questions take priority');
window.__test.recordFinalProgress(priorityApp.state,'wrong',true);
assert.equal(finalPickItem(priorityApp,'final_test_scheduler').item.id,'new','unseen questions come next');
window.__test.recordFinalProgress(priorityApp.state,'wrong',true);
assert.equal(priorityApp.state.finalProgress.items.wrong.streak,2);
assert.equal(priorityApp.state.finalProgress.items.wrong.due-priorityApp.state.finalProgress.clock,60);
window.__test.recordFinalProgress(priorityApp.state,'wrong',false);
assert.equal(priorityApp.state.finalProgress.items.wrong.streak,0);
assert.equal(priorityApp.state.finalProgress.items.wrong.due-priorityApp.state.finalProgress.clock,3);
// Production question IDs start with final-; verify those survive sanitization and reload.
window.__test.recordFinalProgress(priorityApp.state,'final-example',true);
window.__test.recordFinalProgress(priorityApp.state,'final-example',true);
const persisted=window.__test.sanitizeState(JSON.parse(JSON.stringify(priorityApp.state))).finalProgress;
assert.equal(persisted.items['final-example'].streak,2);
assert.equal(persisted.items['final-example'].due,priorityApp.state.finalProgress.items['final-example'].due);
assert.equal(persisted.clock,priorityApp.state.finalProgress.clock);
delete b.final_test_scheduler;
console.log('PASS: focused coverage, weighted mixed distribution, optional grammar and weak/unseen priority');

b.final_retry_test=[{id:'one'},{id:'two'},{id:'three'}];
const retryApp={state:defaultState(),finalRecentIds:[],activeSession:{}};
const first=finalPickItem(retryApp,'final_retry_test'); retryApp.activeSession.finalStudy.cycles.final_retry_test.failed.add(first.item.id); retryApp.finalRecentIds.push(first.item.id);
const second=finalPickItem(retryApp,'final_retry_test'); assert.notEqual(second.item.id,first.item.id,'avoid immediate repetition after a miss');
retryApp.finalRecentIds=[]; const next=[]; for(let i=0;i<2;i++)next.push(finalPickItem(retryApp,'final_retry_test').item.id);
assert(next.includes(first.item.id),'a missed item returns during the cycle'); assert.equal(new Set([first.item.id,second.item.id,...next]).size,3,'unseen items remain available'); delete b.final_retry_test;
console.log('PASS: missed question returns without immediate repetition or losing coverage');
// The same progress follows a question between focused and mixed review.
const adaptiveApp={state:defaultState(),finalRecentIds:[],activeSession:{}};
const focusItems=b.final_time.filter(x=>x.translation).slice(0,3);
const [weak,learned,freshItem]=focusItems;
adaptiveApp.state.hiddenItems=Object.fromEntries(Object.values(b).flat().filter(x=>!focusItems.some(y=>y.id===x.id)).map(x=>[x.id,true]));
window.__test.recordFinalProgress(adaptiveApp.state,learned.id,true);
window.__test.recordFinalProgress(adaptiveApp.state,learned.id,true);
window.__test.recordFinalProgress(adaptiveApp.state,weak.id,false);
adaptiveApp.state.finalProgress.clock+=3;
assert.equal(finalPickItem(adaptiveApp,'final_time').item.id,weak.id,'due missed item beats unseen');
assert.equal(finalPickItem(adaptiveApp,'final_mixed').item.id,weak.id,'due miss is prioritized in mixed review too');
window.__test.recordFinalProgress(adaptiveApp.state,weak.id,true);
assert.equal(finalPickItem(adaptiveApp,'final_mixed').item.id,freshItem.id,'unseen item beats practiced items');
assert(adaptiveApp.state.finalProgress.items[learned.id].due-adaptiveApp.state.finalProgress.clock>50,'two correct answers create a long break');
// A correction on the same question does not count as a new consecutive correct response.
const streakState=defaultState(), streakApp={state:streakState,activeSession:{answered:0,correct:0,incorrect:0,currentStreak:0,bestStreak:0,modules:new Set()},currentQuestion:{id:'final-check',module:'final_time'},currentClass:'spanish2',__classStats:{},updateSessionStatsUI(){},saveSoon(){}};
window.__test.App.recordSessionAnswer.call(streakApp,false);
window.__test.App.recordSessionAnswer.call(streakApp,true);
assert.equal(streakState.finalProgress.items['final-check'].streak,0);
assert.equal(streakState.finalProgress.clock,1);
console.log('PASS: missed and unseen priority, long cooldown, first-try streaks and mixed/focused continuity');

// Exercise adaptive priority against each real Final bank using its actual IDs.
for(const [key,items] of Object.entries(b)) {
 if(key==='final_mixed') continue;
 const [missedItem,masteredItem,newItem]=items.slice(0,3);
 assert(newItem,`${key}: expected at least three items`);
 const practice={state:defaultState(),finalRecentIds:[],activeSession:{}};
 practice.state.hiddenItems=Object.fromEntries(items.filter(x=>![missedItem.id,masteredItem.id,newItem.id].includes(x.id)).map(x=>[x.id,true]));
 window.__test.recordFinalProgress(practice.state,masteredItem.id,true);
 window.__test.recordFinalProgress(practice.state,masteredItem.id,true);
 window.__test.recordFinalProgress(practice.state,missedItem.id,false);
 practice.state.finalProgress.clock+=3;
 assert.equal(finalPickItem(practice,key).item.id,missedItem.id,`${key}: missed item not prioritized`);
 window.__test.recordFinalProgress(practice.state,missedItem.id,true);
 assert.equal(finalPickItem(practice,key).item.id,newItem.id,`${key}: unseen item not prioritized`);
 const record=practice.state.finalProgress.items[masteredItem.id];
 assert.equal(record.streak,2,`${key}: streak`); assert(record.due-practice.state.finalProgress.clock>50,`${key}: cooldown`);
}
// The production localStorage functions persist adaptive state and resume data.
const stored=defaultState();
window.__test.recordFinalProgress(stored,'final-time-reverse-9',true);
window.__test.recordFinalProgress(stored,'final-time-reverse-9',true);
window.__test.recordFinalProgress(stored,'final-reflex-0',false);
stored.activeSessionDrafts.spanish2={session:{id:'session',classId:'spanish2',finalStudy:{topicCounts:{time:1},cycles:{final_time:{seen:['final-time-reverse-9'],failed:[],retried:[]}}}},question:{id:'final-time-reverse-9',module:'final_time',prompt:'Example',finalAnswers:['frecuentemente']},sessionQuestionRecorded:true,activity:'typing'};
window.__test.saveState(stored);
const reloaded=window.__test.getState();
assert.equal(reloaded.finalProgress.clock,3);
assert.equal(reloaded.finalProgress.items['final-time-reverse-9'].streak,2);
assert.equal(reloaded.finalProgress.items['final-reflex-0'].missed,true);
assert.equal(reloaded.activeSessionDrafts.spanish2.question.id,'final-time-reverse-9');
assert.equal(reloaded.activeSessionDrafts.spanish2.sessionQuestionRecorded,true);
assert.equal(reloaded.activeSessionDrafts.spanish2.session.finalStudy.cycles.final_time.seen[0],'final-time-reverse-9');
console.log('PASS: adaptive selection for every individual Final bank and localStorage round-trip');


// Force each authored/generated item through Claro's final-question adapter.
let audited=0;
for(const [key,items] of Object.entries(b)){
 if(key==='final_mixed')continue;
 const auditApp={state:defaultState(),recentByModule:{}};
 const hidden=Object.fromEntries(items.map(item=>[item.id,true]));
 auditApp.state.hiddenItems=hidden;
 for(const item of items){
  delete hidden[item.id];
  for(let trial=0;trial<5;trial++){const q=finalQuestion(auditApp,key);
  assert(q,`${key}: no question for ${item.id}`);assert.equal(q.id,item.id);
  assert(q.prompt && q.expectedDisplay,`${item.id}: missing prompt or answer`);
  assert(q.options.length>=2 && q.options.length<=4,`${item.id}: invalid option count`);
  assert.equal(new Set(q.options.map(window.__test.finalNormalize)).size,q.options.length,`${item.id}: duplicate options`);
  assert.equal(q.options[q.correctIndex],item.answer,`${item.id}: wrong marked option`);
  const valid=new Set(q.finalAnswers.map(window.__test.finalNormalize));
  for(let i=0;i<q.options.length;i++)if(i!==q.correctIndex)assert(!q.options[i].split(';').some(part=>valid.has(window.__test.finalNormalize(part))),`${item.id}: another option matches an accepted answer`);
  }
  hidden[item.id]=true; audited++;
 }
}
let accentAudited=0;
for (const [key,items] of Object.entries(b)) for (const item of items) {
 const typed=item.answer.normalize('NFD').replace(/\u0301/g,'').normalize('NFC');
 if (typed===item.answer) continue;
 assert(grade(item,typed),`${key}/${item.id}: answer without accents rejected`);
 assert(gradeFeedback(item,typed).includes('includes an accent'),`${key}/${item.id}: missing accent note`);
 accentAudited++;
}
assert(accentAudited>0); console.log(`PASS: accents optional with spelling feedback in ${accentAudited} final questions`);
let enyeAudited=0;
for (const [key,items] of Object.entries(b)) for (const item of items) {
 if (!item.answer.includes('ñ')) continue;
 const typed=item.answer.replaceAll('ñ','n');
 assert(grade(item,typed),`${key}/${item.id}: missing ñ rejected`);
 assert(gradeFeedback(item,typed).includes('uses ñ'),`${key}/${item.id}: missing spelling note`);
 enyeAudited++;
}
assert(enyeAudited>0); console.log(`PASS: missing ñ accepted with a spelling note in ${enyeAudited} final questions`);
console.log(`PASS: ${audited} individual questions across five option draws each`);

const serialized=window.__test.serializeFinalStudy(cycleApp.activeSession.finalStudy); const restored=window.__test.restoreFinalStudy(serialized);
assert.equal(restored.cycles.final_sol_vocab.seen.size,b.final_sol_vocab.length);
assert.equal(Object.prototype.toString.call(restored.cycles.final_sol_vocab.seen),'[object Set]');
console.log('PASS: final review coverage survives saved session serialization');

assert.equal(b.final_pictures.length,45);
assert.deepEqual([...new Set(b.final_pictures.map(x=>x.visual.frame))].sort((a,b)=>a-b),[0,1,2,3,4,5,6,7,8]);
for(let frame=0;frame<9;frame++){const items=b.final_pictures.filter(x=>x.visual.frame===frame);assert.equal(items.length,5);assert(items.every(x=>x.prompt.includes('Subject: él')&&x.subjects.includes('él')));}
console.log('PASS: nine pictured activities each cover five tenses with matching subjects');

for(const key of ['final_time','final_reflexive','final_words','final_guadalupe','final_meaning_words','final_sol_vocab']) {
  for(const item of b[key].filter(x=>x.translation)){
    assert(item.prompt.startsWith('Translate into Spanish:'),item.id);
    assert(grade(item,item.answer),`${item.id}: Spanish answer rejected`);
    if(item.sourceEnglish && window.__test.finalNormalize(item.sourceEnglish)!==window.__test.finalNormalize(item.answer)) assert(!grade(item,item.sourceEnglish),`${item.id}: English answer accepted`);
  }
}
// Frequency synonyms and common spelling slips work in focused, mixed, and saved questions.
const frequent=b.final_time.find(x=>x.id==='final-time-reverse-9');
for(const answer of ['frecuentemente','con frecuencia','a menudo']) assert(grade(frequent,answer));
const feedback=gradeFeedback(frequent,'con frequencia');
assert(feedback.includes('✅') && feedback.includes('Also accepted:') && feedback.includes('frecuentemente') && feedback.includes('a menudo'));
assert(!feedback.includes('Also accepted: con frecuencia'), 'do not repeat the entered answer as an alternative');
const dailyFeedback=gradeFeedback(daily,'cada día'); assert(dailyFeedback.includes('todos los días'));
assert(!gradeFeedback(daily,'cada mes').includes('Also accepted:'));
for(const x of b.final_mixed.filter(x=>x.finalTopic==='time' && ['frecuentemente','con frecuencia','a menudo'].includes(x.answer))) assert(grade(x,'a menudo') && grade(x,'con frecuencia'));
const frequencyItems=b.final_time.filter(x=>['frecuentemente','con frecuencia'].includes(x.sourceSpanish) || x.id==='final-time-reverse-9');
assert(frequencyItems.length>=2);
for(const item of frequencyItems) {
  for(const answer of ['frecuentemente','con frecuencia','con frequencia','frequentemente']) assert(grade(item,answer),`${item.id}: rejected ${answer}`);
  assert(!grade(item,'sin frequencia'));
}
for(const item of b.final_mixed.filter(x=>['frecuentemente','con frecuencia'].includes(x.sourceSpanish))) assert(grade(item,'con frequencia'));
assert.equal(window.__test.finalNormalize('con frequencia'),window.__test.finalNormalize('con frecuencia'));
assert.notEqual(window.__test.finalNormalize('no pude'),window.__test.finalNormalize('pude'));
const dailyVocab=b.final_time.find(x=>x.sourceSpanish==='todos los días');assert(grade(dailyVocab,'todos los dias'));assert(grade(dailyVocab,'cada dia'));
const bathroom=b.final_reflexive.find(x=>x.sourceSpanish==='lavarse');assert(grade(bathroom,'lavarse'));assert(!grade(bathroom,'wash oneself'));assert(!grade(bathroom,'lavar'));
const body=b.final_sol_vocab.find(x=>x.sourceSpanish==='el cuerpo');assert(grade({...body,allowArticleDrop:'spanish'},'cuerpo'));
const rabbit=b.final_sol_vocab.find(x=>x.sourceSpanish==='un conejo/un conejito/una liebre');assert(grade(rabbit,'un conejito'));assert(grade(rabbit,'una liebre'));
assert(b.final_sol_vocab.find(x=>x.sourceSpanish==='había').prompt.includes('imperfect'));assert(b.final_sol_vocab.find(x=>x.sourceSpanish==='hubo').prompt.includes('preterite'));
assert(b.final_sol_vocab.filter(x=>x.id.startsWith('final-sol-context-')).every(x=>!x.prompt.includes('What does')));
console.log('PASS: final vocabulary is prompted in English and graded in Spanish, with distinct contexts and alternatives');

for(const [bank,source,alternative] of [['final_guadalupe','edificar','construir'],['final_sol_vocab','acercarse','aproximarse'],['final_reflexive','vestirse','ponerse la ropa']]) {
 const item=b[bank].find(x=>x.sourceSpanish===source);
 assert(grade(item,alternative)); assert(gradeFeedback(item,alternative).includes(source));
 const mixed=b.final_mixed.find(x=>x.id===item.id); assert(mixed && grade(mixed,alternative));
}
const basilica=b.final_guadalupe.find(x=>x.sourceSpanish==='basílica');assert(grade(basilica,'la basilica'));
const throwWord=b.final_sol_vocab.find(x=>x.sourceSpanish==='tirar/lanzar/aventar');assert(grade(throwWord,'arrojar'));
console.log('PASS: Spanish noun articles and equivalent class vocabulary');
