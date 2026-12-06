const textInput = 'textarea, input:is([type="text"], :not([type]))';
let activeRecognition;

export function wireVoice(root) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const makeButton = (label, text) => {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'voice-button';
    control.textContent = text;
    control.setAttribute('aria-label', label);
    control.title = label;
    return control;
  };
  let pending = false;
  const decorate = () => {
    pending = false;
    if (activeRecognition && !activeRecognition.input.isConnected) {
      activeRecognition.recognition.abort();
      activeRecognition = undefined;
    }
    if (Recognition) for (const input of root.querySelectorAll(textInput)) {
      if (input.dataset.voice || input.disabled || input.readOnly) continue;
      input.dataset.voice = 'ready';
      const control = makeButton('语音输入', '🎙');
      const status = document.createElement('small');
      status.className = 'voice-status';
      status.setAttribute('role', 'status');
      input.after(control, status);
      control.onclick = () => {
        if (activeRecognition?.input === input) { activeRecognition.recognition.stop(); return; }
        activeRecognition?.recognition.abort();
        const recognition = new Recognition();
        activeRecognition = { recognition, input };
        recognition.lang = 'zh-CN';
        recognition.interimResults = true;
        const original = input.value;
        let lastFinal = original;
        recognition.onresult = event => {
          const final = [], pendingWords = [];
          for (const result of event.results) (result.isFinal ? final : pendingWords).push(result[0].transcript);
          const limit = input.maxLength < 0 ? Infinity : input.maxLength;
          lastFinal = (original+final.join('')).slice(0, limit);
          input.value = (lastFinal+pendingWords.join('')).slice(0, limit);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        };
        recognition.onerror = () => { status.textContent = '语音输入不可用，可继续打字。'; };
        recognition.onend = () => {
          if (activeRecognition?.recognition === recognition) activeRecognition = undefined;
          if (input.isConnected) {
            input.value = lastFinal;
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
          control.textContent = '🎙';
          control.setAttribute('aria-pressed','false');
          if (status.textContent === '正在聆听…') status.textContent = '';
        };
        try {
          recognition.start();
          control.textContent = '■';
          control.setAttribute('aria-pressed','true');
          status.textContent = '正在聆听…';
        } catch { status.textContent = '暂时无法启动语音输入。'; }
      };
    }
  };
  new MutationObserver(() => {
    if (!pending) { pending = true; queueMicrotask(decorate); }
  }).observe(root, { childList:true, subtree:true });
  decorate();
}

export function downloadFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
}

export async function cardImage(card) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = '"Microsoft YaHei", "PingFang SC", sans-serif';
  const lines = (content, size) => {
    ctx.font = size+'px '+font;
    return String(content).split('\n').flatMap(paragraph => {
      let line = '';
      const rows = [];
      for (const letter of paragraph) {
        if (ctx.measureText(line+letter).width > 900 && line) { rows.push(line); line=''; }
        line+=letter;
      }
      return [...rows,line];
    });
  };
  const body = [card.question,...card.echoes.map((echo,index)=>'回声 '+(index+1)+'\n'+echo.text)];
  const blocks = body.map((value,index)=>lines(value,index===0?36:29));
  canvas.width=1120;
  canvas.height=315+blocks.reduce((size,block)=>size+block.length*48+38,0);
  const gradient=ctx.createLinearGradient(0,0,1120,canvas.height);
  gradient.addColorStop(0,'#f7f4df');gradient.addColorStop(1,'#cfebdc');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,1120,canvas.height);
  ctx.fillStyle='#fffcf2';ctx.beginPath();ctx.roundRect(52,48,1016,canvas.height-96,42);ctx.fill();
  ctx.fillStyle='#315848';ctx.font='bold 49px '+font;ctx.fillText('小刘回声漂流瓶',108,130);
  if(card.fixture){ctx.font='24px '+font;ctx.fillText('演示数据',868,130);}
  ctx.font='25px '+font;ctx.fillText('投放 '+new Date(card.postedAt).toLocaleDateString('zh-CN')+'    制作 '+new Date(card.createdAt).toLocaleDateString('zh-CN'),108,189);
  let y=267;
  blocks.forEach((block,index)=>{
    ctx.font=(index===0?'bold 36':'29')+'px '+font;
    for (const row of block){ctx.fillText(row,108,y);y+=48;}
    y+=38;
  });
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('暂时无法生成图片。')),'image/png'));
}

export async function shareCard(image) {
  const file = new File([image], '小刘回声漂流瓶.png', { type:'image/png' });
  if (navigator.canShare?.({files:[file]})) {
    await navigator.share({ files:[file] });
    return true;
  }
  downloadFile(image, file.name);
  return false;
}
