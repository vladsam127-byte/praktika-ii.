(() => {
  const $ = (id) => document.getElementById(id);
  const api = async (task, messages, extra = {}) => {
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task, messages, ...extra })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Не удалось получить ответ ИИ.");
    return data.reply || "ИИ вернул пустой ответ.";
  };
  const setBusy = (button, busy, text) => {
    if (!button.dataset.label) button.dataset.label = button.textContent;
    button.disabled = busy;
    button.textContent = busy ? "Готовим ответ…" : (text || button.dataset.label);
  };
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === btn));
    document.querySelectorAll(".tool").forEach(x => x.classList.toggle("active", x.id === "panel-" + btn.dataset.tab));
  }));
  let agent = {name:"", role:"", rules:""};
  let history = [];
  try { const saved = JSON.parse(localStorage.getItem("praktika-agent") || "null"); if (saved) { agent = saved; $("agentName").value = saved.name || ""; $("agentRole").value = saved.role || ""; $("agentRules").value = saved.rules || ""; } } catch {}
  $("saveAgent").addEventListener("click", () => {
    agent = {name:$("agentName").value.trim(), role:$("agentRole").value.trim(), rules:$("agentRules").value.trim()};
    if (!agent.role) { $("agentSaved").textContent = "Опишите роль и задачу агента."; return; }
    localStorage.setItem("praktika-agent", JSON.stringify(agent));
    $("agentChatTitle").textContent = agent.name || "Мой ИИ-агент";
    $("agentSaved").textContent = "Агент сохранён в этом браузере. Можно начинать диалог.";
  });
  const addBubble = (parent, text, who) => { const el = document.createElement("div"); el.className = "bubble " + who; el.textContent = text; parent.appendChild(el); parent.scrollTop = parent.scrollHeight; };
  $("agentForm").addEventListener("submit", async e => {
    e.preventDefault(); const text = $("agentMessage").value.trim(); if (!text) return;
    if (!agent.role) { $("agentSaved").textContent = "Сначала создайте и сохраните агента."; return; }
    $("agentMessage").value = ""; addBubble($("agentMessages"), text, "user");
    const btn = $("agentForm").querySelector("button"); setBusy(btn,true);
    try {
      history.push({role:"user",content:text});
      const reply = await api("agent", history, {agent:{name:agent.name,role:agent.role,rules:agent.rules}});
      history.push({role:"assistant",content:reply}); addBubble($("agentMessages"),reply,"bot");
      if (history.length > 12) history = history.slice(-12);
    } catch(err) { addBubble($("agentMessages"),err.message,"bot"); history.pop(); }
    finally { setBusy(btn,false,"↑"); }
  });
  $("pdfFile").addEventListener("change", async e => {
    const file = e.target.files[0]; if (!file) return;
    if (file.type !== "application/pdf" || file.size > 8*1024*1024) { $("pdfStatus").textContent = "Выберите PDF размером до 8 МБ."; return; }
    if (!window.pdfjsLib) { $("pdfStatus").textContent = "Не загрузился модуль чтения PDF. Вставьте текст вручную."; return; }
    $("pdfStatus").textContent = "Извлекаем текст из PDF…";
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      const doc = await pdfjsLib.getDocument({data: await file.arrayBuffer()}).promise;
      let text = "";
      for (let i=1;i<=Math.min(doc.numPages,40);i++) { const page=await doc.getPage(i); const content=await page.getTextContent(); text += "\n[Страница "+i+"]\n"+content.items.map(x=>x.str).join(" ")+"\n"; if(text.length>18000) break; }
      $("pdfText").value = text.slice(0,18000);
      $("pdfStatus").textContent = "Извлечено страниц: "+Math.min(doc.numPages,40)+". Проверьте текст и нажмите «Проанализировать документ».";
    } catch(err) { $("pdfStatus").textContent = "Не удалось прочитать PDF. Возможно, это скан. Попробуйте вставить текст вручную."; }
  });
  $("analyzePdf").addEventListener("click", async () => {
    const text = $("pdfText").value.trim(); if(!text){$("pdfStatus").textContent="Добавьте PDF или вставьте текст документа.";return;}
    const btn=$("analyzePdf");setBusy(btn,true);
    try{$("pdfAnswer").textContent=await api("document",[{role:"user",content:$("pdfTask").value+"\n\nТекст документа:\n"+text}]);}
    catch(e){$("pdfAnswer").textContent=e.message;}finally{setBusy(btn,false);}
  });
  let completed = new Set(JSON.parse(localStorage.getItem("praktika-learning-progress") || "[]"));
  const renderProgress = () => { const p=Math.round(completed.size/5*100);$("progressText").textContent=p+"%";$("progressBar").style.width=p+"%"; };
  $("makePlan").addEventListener("click", async () => {
    const goal=$("learnGoal").value.trim();if(!goal){$("learningPlan").textContent="Напишите, чему хотите научиться.";return;}
    const btn=$("makePlan");setBusy(btn,true);
    try {
      const plan=await api("mentor",[{role:"user",content:"Составь план обучения по цели: "+goal+". Уровень: "+$("learnLevel").value+". Время: "+$("learnTime").value+". Дай ровно 5 практических занятий, каждое с коротким названием, объяснением и конкретным заданием. Ответ на русском."}]);
      $("learningPlan").innerHTML=escapeHtml(plan).replace(/\n/g,"<br>")+"<hr><b>Отмечайте занятия по мере выполнения:</b><div id='lessonChecks'></div>";
      const wrap=$("lessonChecks");
      for(let i=1;i<=5;i++){const label=document.createElement("label");label.style.cssText="display:flex;gap:9px;align-items:center;margin:10px 0;font-size:12px;color:#dce5d8";const cb=document.createElement("input");cb.type="checkbox";cb.checked=completed.has(i);cb.addEventListener("change",()=>{cb.checked?completed.add(i):completed.delete(i);localStorage.setItem("praktika-learning-progress",JSON.stringify([...completed]));renderProgress();});label.append(cb,document.createTextNode("Занятие "+i+" выполнено"));wrap.append(label);}
      renderProgress();
    }catch(e){$("learningPlan").textContent=e.message;}finally{setBusy(btn,false);}
  });
  $("businessPlan").addEventListener("click", async () => {
    const idea=$("bizIdea").value.trim();if(!idea){$("businessAnswer").textContent="Опишите вашу бизнес-идею.";return;}
    const btn=$("businessPlan");setBusy(btn,true);
    try{$("businessAnswer").textContent=await api("business",[{role:"user",content:"Разработай реалистичный стартовый план бизнеса на русском. Идея: "+idea+". Рынок: "+$("bizMarket").value+". Аудитория: "+$("bizAudience").value+". Бюджет: "+$("bizBudget").value+". Дополнительно: "+$("bizExtra").value+". Структура: проверка спроса, предложение, конкуренты и гипотезы, первые 10 клиентов, бесплатные каналы продвижения, примерный бюджет, план на 30 дней, риски. Не выдумывай факты и отмечай допущения."}]);}
    catch(e){$("businessAnswer").textContent=e.message;}finally{setBusy(btn,false);}
  });
  let recognition = null;
  $("voiceStart").addEventListener("click", () => {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if(!Speech){$("voiceStatus").textContent="Этот браузер не поддерживает распознавание речи. Введите вопрос вручную.";return;}
    if(recognition){recognition.stop();return;}
    recognition=new Speech();recognition.lang="ru-RU";recognition.interimResults=false;
    recognition.onstart=()=>{$("voiceStart").classList.add("listening");$("voiceStatus").textContent="Слушаю… Говорите.";};
    recognition.onresult=e=>{$("voiceInput").value=e.results[0][0].transcript;$("voiceStatus").textContent="Речь распознана. Нажмите «Спросить ИИ».";};
    recognition.onerror=()=>{$("voiceStatus").textContent="Не удалось распознать речь. Проверьте разрешение на микрофон."};
    recognition.onend=()=>{$("voiceStart").classList.remove("listening");recognition=null;};
    recognition.start();
  });
  $("voiceAsk").addEventListener("click",async()=>{const q=$("voiceInput").value.trim();if(!q){$("voiceStatus").textContent="Сначала задайте вопрос.";return;}const btn=$("voiceAsk");setBusy(btn,true);try{$("voiceAnswer").textContent=await api("voice",[{role:"user",content:q}]);}catch(e){$("voiceAnswer").textContent=e.message;}finally{setBusy(btn,false);}});
  $("voiceSpeak").addEventListener("click",()=>{if(!("speechSynthesis" in window)){ $("voiceStatus").textContent="Озвучивание не поддерживается браузером.";return;}const t=$("voiceAnswer").textContent;if(!t)return;window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang="ru-RU";window.speechSynthesis.speak(u);});
  renderProgress();
})();