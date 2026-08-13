import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { getFirestore, collection, doc, query, where, onSnapshot, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

const firebaseConfig = window.FIREBASE_CONFIG || {};
const hasFirebaseConfig = Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId);
const firebaseApp = hasFirebaseConfig ? initializeApp(firebaseConfig) : null;
const auth = firebaseApp ? getAuth(firebaseApp) : null;
const db = firebaseApp ? getFirestore(firebaseApp) : null;

document.addEventListener('DOMContentLoaded', () => {
  let isGuestMode = false;
  // 主題切換：記住使用者上次選擇，預設為奶茶暖色。
  const themeChoices = document.querySelectorAll('[data-theme-choice]');
  const savedTheme = localStorage.getItem('clipboardTimelineTheme');
  const initialTheme = savedTheme === 'capoo' ? 'capoo' : 'milktea';

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    themeChoices.forEach((button) => {
      const isActive = button.dataset.themeChoice === theme;
      button.classList.toggle('active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    });
    if (!isGuestMode) localStorage.setItem('clipboardTimelineTheme', theme);
  }

  themeChoices.forEach((button) => {
    button.addEventListener('click', () => applyTheme(button.dataset.themeChoice));
  });
  applyTheme(initialTheme);

  const NOTES_STORAGE_KEY = 'clipboard_timeline_notes_v1';
  const notesModalBackdrop = document.getElementById('notesModalBackdrop');
  const notesList = document.getElementById('notesList');
  const notesEmpty = document.getElementById('notesEmpty');
  const notesCount = document.getElementById('notesCount');
  const notesSearch = document.getElementById('notesSearch');
  const notesEditor = document.getElementById('notesEditor');
  const noteTitleInput = document.getElementById('noteTitleInput');
  const noteContentInput = document.getElementById('noteContentInput');
  const noteSaveStatus = document.getElementById('noteSaveStatus');
  const btnDeleteNote = document.getElementById('btnDeleteNote');
  const btnUndoLast = document.getElementById('btnUndoLast');
  const undoToast = document.getElementById('undoToast');
  const undoToastText = document.getElementById('undoToastText');
  const btnUndoToast = document.getElementById('btnUndoToast');
  let lastUndoAction = null;
  let undoToastTimer = null;
  const setUndoAction = (message, restore) => {
    lastUndoAction = restore; btnUndoLast.disabled = false; undoToastText.textContent = message; undoToast.hidden = false;
    clearTimeout(undoToastTimer); undoToastTimer = setTimeout(() => { undoToast.hidden = true; }, 8000);
  };
  const runUndo = () => {
    if (!lastUndoAction) return;
    const restore = lastUndoAction; lastUndoAction = null; btnUndoLast.disabled = true; undoToast.hidden = true; clearTimeout(undoToastTimer); restore();
  };
  btnUndoLast.addEventListener('click', runUndo);
  btnUndoToast.addEventListener('click', runUndo);
  document.addEventListener('keydown', (event) => {
    const isUndoShortcut = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z';
    if (!isUndoShortcut || !lastUndoAction) return;

    const target = event.target;
    const isEditingText = target instanceof HTMLElement && (
      target.isContentEditable ||
      target.matches('input, textarea, select')
    );
    if (isEditingText) return;

    event.preventDefault();
    runUndo();
  });
  let notes = [];
  let activeNoteId = null;
  try { const saved = JSON.parse(localStorage.getItem(NOTES_STORAGE_KEY) || '[]'); notes = Array.isArray(saved) ? saved : []; } catch (error) { console.warn('筆記資料讀取失敗', error); }
  const persistNotes = () => { localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes)); notesCount.textContent = String(notes.length); };
  const formatNoteTime = (value) => new Intl.DateTimeFormat('zh-TW', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
  const renderNotes = () => {
    const keyword = notesSearch.value.trim().toLocaleLowerCase('zh-TW');
    const visible = [...notes].sort((a,b) => new Date(b.updatedAt) - new Date(a.updatedAt)).filter((note) => `${note.title} ${note.content}`.toLocaleLowerCase('zh-TW').includes(keyword));
    notesList.innerHTML = '';
    visible.forEach((note) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = `note-list-item${note.id === activeNoteId ? ' active' : ''}`;
      const title = document.createElement('strong'); title.textContent = note.title || '未命名筆記';
      const preview = document.createElement('span'); preview.textContent = note.content.replace(/\s+/g, ' ').trim() || '尚無內容';
      const time = document.createElement('time'); time.textContent = formatNoteTime(note.updatedAt);
      button.append(title, preview, time); button.addEventListener('click', () => selectNote(note.id)); notesList.appendChild(button);
    });
    notesEmpty.style.display = visible.length ? 'none' : 'block'; notesCount.textContent = String(notes.length);
    document.querySelectorAll('.sticker-note-checkbox').forEach((button) => { const saved = notes.some((note) => note.sourceTaskId === button.dataset.taskId); button.classList.toggle('checked', saved); button.setAttribute('aria-checked', String(saved)); });
  };
  const selectNote = (id) => { activeNoteId = id; const note = notes.find((item) => item.id === id); noteTitleInput.value = note?.title || ''; noteContentInput.value = note?.content || ''; btnDeleteNote.disabled = !note; noteSaveStatus.textContent = note ? `最後更新：${formatNoteTime(note.updatedAt)}` : ''; renderNotes(); };
  const openNotes = (id = null) => { notesModalBackdrop.style.display = 'flex'; if (id) selectNote(id); else if (notes.length) selectNote(activeNoteId || notes[0].id); else selectNote(null); };
  const closeNotes = () => { notesModalBackdrop.style.display = 'none'; };
  document.getElementById('btnOpenNotes').addEventListener('click', () => openNotes());
  document.getElementById('btnCloseNotes').addEventListener('click', closeNotes);
  notesSearch.addEventListener('input', renderNotes);
  notesModalBackdrop.addEventListener('click', (event) => { if (event.target === notesModalBackdrop) closeNotes(); });
  notesEditor.addEventListener('submit', (event) => { event.preventDefault(); const note = notes.find((item) => item.id === activeNoteId); if (!note) return; note.title = noteTitleInput.value.trim() || '未命名筆記'; note.content = noteContentInput.value.trim(); note.updatedAt = new Date().toISOString(); persistNotes(); renderNotes(); noteSaveStatus.textContent = '已儲存'; });
  btnDeleteNote.addEventListener('click', () => {
    if (!activeNoteId) return;
    const deletedIndex = notes.findIndex((item) => item.id === activeNoteId); const deletedNote = notes[deletedIndex];
    if (!deletedNote || !confirm(`確定要刪除筆記「${deletedNote.title || '未命名筆記'}」嗎？`)) return;
    notes.splice(deletedIndex, 1); activeNoteId = null; persistNotes(); if (notes.length) selectNote(notes[0].id); else selectNote(null);
    setUndoAction('筆記已刪除', () => { notes.splice(deletedIndex, 0, deletedNote); persistNotes(); openNotes(deletedNote.id); });
  });
  renderNotes();

  // 隨機名人佳句設定
  const quotes = [
    "「你要記住身為一個過來人，我已經過來了。」",
    "「沒有什麼困難是沒有困難的，你要記住：你的後背就在你的背後。」",
    "「財富的積累就是要靠累積財富。」",
    "「當你撐不住的時候，你一定要撐住！！除非撐不住。」",
    "「聽君一席話，如聽一席話。」",
    "「我上次這麼無語的時候，還是上次。」",
    "「如果你沒說錯的話，那就是沒說錯的話。」",
    "「這西紅柿，吃起來有一股番茄味。」",
    "「二十四小時過去之後，一天就過去了。」",
    "「人每呼吸六十秒，生命就會減少一分鐘。」",
    "「只要你願意多花點時間了解我，你就會發現你多花了點時間。」",
    "「今天星期三，明天星期四，後天就是星期五了！」",
    "「如果你每天省下一杯奶茶的錢，十天後你就能買十杯奶茶。」",
    "「關於明天的事兒，後天我們就知道了。」",
    "「研究發現，吃飯可以有效緩解飢餓。」",
    "「只要不花錢，你的錢就夠花。」",
    "「如果你是我姐妹，那我們就是姐妹。」",
    "「只要你肯向後退一步，你就會發現你退後了一步。」",
    "「能力越強的人，他的能力通常就越強。」",
    "「只要不出意外的話，馬上就要出意外了。」",
    "「在我的後園，可以看見牆外有兩株樹，一株是棗樹，還有一株也是棗樹。」",
    "「只要你願意努力，你就會發現你正在努力。」",
    "「據我所知，我一無所知。」",
    "「這件事具體怎麼樣，還要看具體的情況。」"
  ];
  const bottomQuote = document.getElementById('bottomQuote');
  if (bottomQuote) {
    const randomQuote = quotes[Math.floor(Math.random() * quotes.length)];
    bottomQuote.textContent = randomQuote;
  }

  let isTimelineInitialized = false;
  let isLoadingFromStorage = false;
  // 每次切換日期都建立新的載入版本，避免前一日圖片延遲載入後混進目前畫面。
  let scheduleLoadVersion = 0;
  const timelineGrid = document.getElementById('timelineGrid');
  const imagesContainer = document.getElementById('imagesContainer');
  const authScreen = document.getElementById('authScreen');
  const authMessage = document.getElementById('authMessage');
  const btnGoogleLogin = document.getElementById('btnGoogleLogin');
  const btnGuestStart = document.getElementById('btnGuestStart');
  const btnLogout = document.getElementById('btnLogout');
  const authUserControls = document.getElementById('authUserControls');
  const authUserName = document.getElementById('authUserName');
  const guestDataNotice = document.getElementById('guestDataNotice');
  let currentUser = null;
  const guestSchedules = new Map();
  let unsubscribeTasks = null;
  let loadedTaskIds = new Set();

  // 1. 動態生成時間軸背景網格 (08:00 到 18:00，共 10 個小時區間)
  const startTime = 8;
  const endTime = 18;

  for (let hour = startTime; hour < endTime; hour++) {
    const timeString = `${hour.toString().padStart(2, '0')}:00`;
    
    const row = document.createElement('div');
    row.className = 'hour-row';

    const label = document.createElement('div');
    label.className = 'hour-label';
    label.textContent = timeString;

    const slot = document.createElement('div');
    slot.className = 'hour-slot';

    row.appendChild(label);
    row.appendChild(slot);
    timelineGrid.appendChild(row);
  }

  // 新增最底部的 18:00 標籤，使其對齊底部邊界
  const extraLabel = document.createElement('div');
  extraLabel.className = 'hour-label-end';
  extraLabel.textContent = '18:00';
  timelineGrid.appendChild(extraLabel);

  // 2. 監聽貼上事件 (Paste Event)
  window.addEventListener('paste', (event) => {
    if (!currentUser && !isGuestMode) return;
    const items = (event.clipboardData || event.originalEvent.clipboardData).items;
    
    for (const item of items) {
      if (item.type.indexOf('image') !== -1) {
        const file = item.getAsFile();
        const reader = new FileReader();

        reader.onload = (e) => {
          createSticker(e.target.result);
        };

        reader.readAsDataURL(file);
      }
    }
  });

  // 3. 建立並渲染圖片貼圖元件 (支援載入存檔)
  function createSticker(imageSrc, savedState = null) {
    const wrapper = document.createElement('div');
    wrapper.className = 'sticker-wrapper';
    wrapper.dataset.type = 'image';
    wrapper.dataset.taskId = savedState?.id || crypto.randomUUID();
    wrapper.dataset.note = savedState?.note || '';
    wrapper.dataset.scheduleDate = savedState?.scheduleDate || toolbarDateInput?.value || '';

    if (savedState && savedState.completed) {
      wrapper.classList.add('completed');
    }

    // 建立圖片元素
    const img = document.createElement('img');
    img.src = imageSrc;
    img.className = 'image-sticker-media';
    const imageCard = document.createElement('div');
    imageCard.className = 'image-sticker-card';
    const note = document.createElement('textarea');
    note.className = 'image-sticker-note';
    note.placeholder = '在這裡記錄流程、重點與後續事項…';
    note.value = wrapper.dataset.note;
    note.addEventListener('input', () => {
      wrapper.dataset.note = note.value;
      if (isTimelineInitialized) saveToLocalStorage();
    });
    note.addEventListener('pointerdown', (event) => event.stopPropagation());
    imageCard.append(img, note);
    
    // 雙擊貼圖 wrapper 時，若是圖片貼圖則開啟黑曜石燈箱大圖檢視器
    img.addEventListener('dblclick', (e) => {
      // 確保不是雙擊到刪除按鈕、核取方塊等子元素
      if (
        e.target.classList.contains('sticker-checkbox') ||
        e.target.classList.contains('sticker-btn-delete') || 
        e.target.classList.contains('sticker-resize-handle')
      ) {
        return;
      }
      e.stopPropagation();
      openLightbox(img.src);
    });
    
    // 阻止瀏覽器原生的圖片拖放幽靈虛影行為
    img.addEventListener('dragstart', (e) => {
      e.preventDefault();
    });
    
    // 建立核取方塊 (Checkbox)
    const checkbox = document.createElement('div');
    checkbox.className = 'sticker-checkbox';
    checkbox.title = '標示為已完成';
    checkbox.addEventListener('click', (e) => {
      e.stopPropagation();
      wrapper.classList.toggle('completed');
      updateTaskProgress();
      if (isTimelineInitialized) saveToLocalStorage();
    });

    // 建立刪除按鈕
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'sticker-btn-delete';
    deleteBtn.innerHTML = '×';
    deleteBtn.title = '刪除圖片';
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!confirm('確定要刪除這張圖片嗎？')) return;
      const parent = wrapper.parentNode;
      const nextSibling = wrapper.nextSibling;
      wrapper.remove();
      updateTaskProgress();
      if (isTimelineInitialized) saveToLocalStorage();
      setUndoAction('圖片已刪除', () => {
        parent.insertBefore(wrapper, nextSibling);
        updateTaskProgress();
        if (isTimelineInitialized) saveToLocalStorage();
      });
    });

    // 建立縮放把手
    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'sticker-resize-handle';

    wrapper.appendChild(checkbox);
    wrapper.appendChild(imageCard);
    wrapper.appendChild(deleteBtn);
    wrapper.appendChild(resizeHandle);
    imagesContainer.appendChild(wrapper);
    updateTaskProgress();

    // 圖片載入完成後設定定位與大小
    img.onload = () => {
      // 若使用者已切換到其他日期，捨棄前一次載入中的圖片。
      if (savedState?.loadVersion && savedState.loadVersion !== scheduleLoadVersion) {
        wrapper.remove();
        return;
      }
      const containerWidth = imagesContainer.clientWidth;
      const containerHeight = imagesContainer.clientHeight;
      const imageAspectRatio = img.naturalHeight / img.naturalWidth;
      const totalRows = 10;
      const rowHeight = containerHeight / totalRows;

      if (savedState) {
        // 使用載入的進度設定
        wrapper.style.width = savedState.width;
        wrapper.style.height = savedState.height;
        wrapper.style.left = savedState.left;
        wrapper.style.top = savedState.top;
      } else {
        // 預設高度為一格 (一個小時的高度)
        const defaultHeight = Math.min(containerHeight * 0.66, rowHeight * 5);
        const textZoneWidth = containerWidth * 0.42;
        const zoneWidth = containerWidth - textZoneWidth;
        const defaultWidth = Math.min(defaultHeight / imageAspectRatio, zoneWidth - 32);

        wrapper.style.width = `${defaultWidth}px`;
        wrapper.style.height = `${defaultHeight}px`;

        // 圖片預設放在右半部的圖片區
        wrapper.style.left = `${textZoneWidth + (zoneWidth - defaultWidth) / 2}px`;
        wrapper.style.top = `${(containerHeight - defaultHeight) / 2}px`;
      }

      // 確保不論是載入存檔還是全新建立，都初始化拖曳與縮放
      const cardAspectRatio = (parseFloat(wrapper.style.height) || 1) / (parseFloat(wrapper.style.width) || 1);
      initDragAndResize(wrapper, resizeHandle, cardAspectRatio);
      // 只有在時間軸初始化完成後（手動操作時），才觸發自動存檔；避免載入過程中覆蓋資料
      if (isTimelineInitialized && !savedState) {
        saveToLocalStorage();
      }
    };

    // 針對 Base64 或已快取的圖片，如果已經加載完成，手動觸發 onload
    if (img.complete) {
      img.onload();
    }
  }

  // 安全的 Markdown 連結格式化函數
  function formatMarkdownLinks(rawText) {
    const escaped = rawText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
    const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
    return escaped.replace(mdLinkRegex, (match, linkText, url) => {
      return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="sticker-link" onclick="event.stopPropagation();">${linkText}</a>`;
    });
  }

  // 3.5 建立並渲染文字貼圖元件 (支援雙擊編輯、自適應換行、自由縮放)
  function createTextSticker(text, x, y, savedState = null) {
    const wrapper = document.createElement('div');
    wrapper.className = 'sticker-wrapper';
    wrapper.dataset.type = 'text';
    wrapper.dataset.taskId = savedState?.id || crypto.randomUUID();
    wrapper.dataset.scheduleDate = savedState?.scheduleDate || toolbarDateInput?.value || '';
    const assignedSupervisor = savedState?.supervisor || '';
    const hasSavedLayout = Boolean(savedState?.width && savedState?.height);
    if (assignedSupervisor) wrapper.dataset.supervisor = assignedSupervisor;

    if (savedState && savedState.completed) {
      wrapper.classList.add('completed');
    }

    // 建立文字內容容器
    const content = document.createElement('div');
    content.className = 'text-sticker-content';
    content.dataset.rawText = savedState?.title || text;
    // 事項日期一律綁定目前行事曆日期，作為資料篩選的依據。
    content.dataset.documentDate = savedState?.documentDate || wrapper.dataset.scheduleDate;
    content.dataset.urgency = savedState?.urgency || 'normal';
    const renderTextContent = (rawText) => {
      const supervisorBadge = assignedSupervisor
        ? `<div class="text-sticker-supervisor">${formatMarkdownLinks(assignedSupervisor)} 指派</div>`
        : '';
      const urgency = content.dataset.urgency || 'normal';
      const urgencyText = { low: '一般', normal: '普通', high: '緊急', urgent: '最緊急' }[urgency] || '普通';
      const dateText = content.dataset.documentDate || '未設定日期';
      content.innerHTML = `${supervisorBadge}<div class="document-card-header"><span class="document-card-type">公文事項</span><span class="document-urgency urgency-${urgency}">${urgencyText}</span></div><div class="text-sticker-inner">${formatMarkdownLinks(rawText)}</div><div class="document-card-meta"><span>${dateText}</span><button type="button" class="document-edit-button" data-action="edit">編輯</button></div>`;
    };
    renderTextContent(text);
    content.style.setProperty('--sticker-text-color', localStorage.getItem('timeline_text_color') || '#5b4032');

    // 建立核取方塊 (Checkbox)
    const checkbox = document.createElement('div');
    checkbox.className = 'sticker-checkbox';
    checkbox.title = '標示為已完成';
    checkbox.addEventListener('click', (e) => {
      e.stopPropagation();
      wrapper.classList.toggle('completed');
      updateTaskProgress();
      if (isTimelineInitialized) saveToLocalStorage();
    });

    const noteCheckbox = document.createElement('button');
    noteCheckbox.type = 'button'; noteCheckbox.className = 'sticker-note-checkbox'; noteCheckbox.dataset.taskId = wrapper.dataset.taskId;
    noteCheckbox.setAttribute('role', 'checkbox'); noteCheckbox.setAttribute('aria-label', '加入我的筆記'); noteCheckbox.setAttribute('aria-checked', 'false');
    noteCheckbox.addEventListener('pointerdown', (event) => event.stopPropagation());
    noteCheckbox.addEventListener('click', (event) => {
      event.stopPropagation();
      const existing = notes.find((note) => note.sourceTaskId === wrapper.dataset.taskId);
      if (existing) {
        if (!confirm(`確定要取消「${existing.title || '未命名事項'}」的筆記嗎？`)) return;
        const deletedIndex = notes.findIndex((note) => note.id === existing.id);
        notes = notes.filter((note) => note.id !== existing.id);
        if (activeNoteId === existing.id) activeNoteId = null;
        persistNotes();
        renderNotes();
        setUndoAction('已取消加入筆記', () => {
          notes.splice(deletedIndex, 0, existing);
          activeNoteId = existing.id;
          persistNotes();
          renderNotes();
        });
        return;
      }
      const rawText = (content.dataset.rawText || content.textContent || '未命名事項').trim();
      const now = new Date().toISOString();
      const note = { id: `note-${Date.now()}`, sourceTaskId: wrapper.dataset.taskId, title: rawText, content: `事項：${rawText}\n日期：${content.dataset.documentDate || wrapper.dataset.scheduleDate || '未設定日期'}\n類別：${content.dataset.urgency || '普通'}`, createdAt: now, updatedAt: now };
      notes.push(note); activeNoteId = note.id; persistNotes(); renderNotes();
    });

    // 建立刪除按鈕
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'sticker-btn-delete';
    deleteBtn.innerHTML = '×';
    deleteBtn.title = '刪除文字';
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const taskTitle = content.dataset.rawText || '未命名事項';
      if (!confirm(`確定要刪除事項「${taskTitle}」嗎？`)) return;
      const parent = wrapper.parentNode;
      const nextSibling = wrapper.nextSibling;
      wrapper.remove();
      updateTaskProgress();
      if (isTimelineInitialized) saveToLocalStorage();
      refreshTaskManager();
      setUndoAction('事項已刪除', () => {
        parent.insertBefore(wrapper, nextSibling);
        updateTaskProgress();
        if (isTimelineInitialized) saveToLocalStorage();
        refreshTaskManager();
      });
    });

    // 建立縮放把手
    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'sticker-resize-handle';

    wrapper.appendChild(checkbox);
    wrapper.appendChild(noteCheckbox);
    wrapper.appendChild(content);
    wrapper.appendChild(deleteBtn);
    wrapper.appendChild(resizeHandle);
    imagesContainer.appendChild(wrapper);
    updateTaskProgress();
    renderNotes();

    const containerWidth = imagesContainer.clientWidth;
    const containerHeight = imagesContainer.clientHeight;
    const totalRows = 10;
    const rowHeight = containerHeight / totalRows;

    // 預設文字高寬比 (1 : 1.8)
    let textAspectRatio = 1 / 1.8;

    if (hasSavedLayout) {
      wrapper.style.width = savedState.width;
      wrapper.style.height = savedState.height;
      wrapper.style.left = savedState.left;
      wrapper.style.top = savedState.top;

      // 根據存檔計算真實的比例
      const savedWidth = parseFloat(savedState.width);
      const savedHeight = parseFloat(savedState.height);
      if (savedWidth > 0) {
        textAspectRatio = savedHeight / savedWidth;
      }
    } else {
      // 預設高度為一格 (一個小時的高度)，預設寬度為高度的 1.8 倍
      const defaultHeight = rowHeight;
      const defaultWidth = defaultHeight * 1.8;
      
      wrapper.style.width = `${defaultWidth}px`;
      wrapper.style.height = `${defaultHeight}px`;
      
      // 確保不出邊界
      let left = x;
      let top = y;
      const textZoneWidth = containerWidth * 0.42;
      if (left + defaultWidth > textZoneWidth) left = textZoneWidth - defaultWidth;
      if (left < 0) left = 0;
      if (top + defaultHeight > containerHeight) top = containerHeight - defaultHeight;
      if (top < 0) top = 0;

      wrapper.style.left = `${left}px`;
      wrapper.style.top = `${top}px`;
    }

    // 雙擊編輯文字
    const openEditor = (e) => {
      e.stopPropagation();
      // 如果已經在編輯狀態中則跳過
      if (wrapper.querySelector('.text-sticker-editor')) return;

      const editor = document.createElement('form');
      editor.className = 'text-sticker-editor document-editor';
      const titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.placeholder = '公文項目名稱';
      titleInput.value = content.dataset.rawText || '';
      const dateInput = document.createElement('input');
      dateInput.type = 'date';
      dateInput.value = wrapper.dataset.scheduleDate;
      dateInput.disabled = true;
      dateInput.title = '事項日期由上方行事曆日期決定';
      const urgencyInput = document.createElement('select');
      [['low', '一般'], ['normal', '普通'], ['high', '緊急'], ['urgent', '最緊急']].forEach(([value, label]) => urgencyInput.add(new Option(label, value, false, value === (content.dataset.urgency || 'normal'))));
      const saveButton = document.createElement('button');
      saveButton.type = 'submit';
      saveButton.textContent = '完成';
      editor.append(titleInput, dateInput, urgencyInput, saveButton);

      // 替換內容為編輯器
      wrapper.replaceChild(editor, content);
      titleInput.focus();
      titleInput.select();

      const finishEditing = () => {
        const newText = titleInput.value.trim() || '未命名公文事項';
        content.dataset.rawText = newText;
        content.dataset.documentDate = wrapper.dataset.scheduleDate;
        content.dataset.urgency = urgencyInput.value;
        renderTextContent(newText);
        if (wrapper.contains(editor)) {
          wrapper.replaceChild(content, editor);
        }
        if (isTimelineInitialized) saveToLocalStorage();
      };

      editor.addEventListener('submit', (evt) => { evt.preventDefault(); finishEditing(); });
    };

    // 保留雙擊操作，同時提供按鈕，避免拖曳手勢或裝置事件使雙擊失效。
    wrapper.addEventListener('dblclick', openEditor);
    content.addEventListener('dblclick', openEditor);
    wrapper.addEventListener('click', (e) => {
      if (e.target.closest('.document-edit-button')) openEditor(e);
    });

    // 初始化拖曳與等比例格線吸附縮放 (傳入文字高寬比)
    initDragAndResize(wrapper, resizeHandle, textAspectRatio, openEditor);
    if (isTimelineInitialized && !hasSavedLayout) saveToLocalStorage();
  }

  // 全域 z-index 管理，點擊元件時將其置於最上層
  let maxZIndex = 100;
  function bringToFront(element) {
    maxZIndex++;
    element.style.zIndex = maxZIndex;
  }

  // 4. 實作流暢的拖曳與縮放邏輯 (使用 PointerEvents 支援滑鼠與觸控)
  function initDragAndResize(wrapper, resizeHandle, aspectRatio, onDoubleActivate = null) {
    let isDragging = false;
    let isResizing = false;

    let startX, startY;
    let startLeft, startTop;
    let startWidth, startHeight;
    let changed = false;
    let lastStationaryTapAt = 0;
    let stationaryTapTimer = null;
    const movementThreshold = 3;

    // 點擊 wrapper 觸發拖曳與置於最上層
    wrapper.addEventListener('pointerdown', (e) => {
      // 元件被點擊的瞬間，立刻將其 z-index 置於最上層
      bringToFront(wrapper);

      // 排除點擊核取方塊、刪除按鈕、縮放把手、文字編輯器或超連結
      if (
        e.target.classList.contains('sticker-checkbox') ||
        e.target.classList.contains('sticker-btn-delete') || 
        e.target.classList.contains('sticker-resize-handle') ||
        e.target.closest('.document-edit-button') ||
        e.target.closest('.text-sticker-editor') ||
        e.target.tagName.toLowerCase() === 'a' ||
        e.target.closest('a')
      ) {
        return;
      }

      isDragging = true;
      changed = false;
      wrapper.classList.add('active');
      wrapper.setPointerCapture(e.pointerId);

      // 取得初始狀態
      startX = e.clientX;
      startY = e.clientY;
      startLeft = parseFloat(wrapper.style.left) || 0;
      startTop = parseFloat(wrapper.style.top) || 0;
    });

    // 點擊縮放把手觸發縮放
    resizeHandle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      isResizing = true;
      changed = false;
      resizeHandle.setPointerCapture(e.pointerId);

      startX = e.clientX;
      startY = e.clientY;
      startWidth = wrapper.clientWidth;
      startHeight = wrapper.clientHeight;

      e.preventDefault();
    });

    // 全域 pointermove 處理
    window.addEventListener('pointermove', (e) => {
      const containerWidth = imagesContainer.clientWidth;
      const containerHeight = imagesContainer.clientHeight;

      if (isDragging) {
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.abs(dx) > movementThreshold || Math.abs(dy) > movementThreshold) changed = true;

        let newLeft = startLeft + dx;
        let newTop = startTop + dy;

        const totalRows = 10;
        const rowHeight = containerHeight / totalRows;
        const snapStep = 0.5 * rowHeight; // 半小時一格

        // 磁吸貼齊時間格線：當貼近半小時/整點刻度時自動吸附
        const k = Math.round(newTop / snapStep);
        if (k >= 0 && k <= 20) {
          const snappedTop = k * snapStep;
          const diff = Math.abs(newTop - snappedTop);
          const snapThreshold = 15; // 磁吸感範圍 (15 像素)

          if (diff < snapThreshold) {
            newTop = snappedTop; // 觸發磁吸！
          }
        }

        // 邊界檢查：文字限制在左區，圖片限制在右區
        const width = wrapper.clientWidth;
        const height = wrapper.clientHeight;
        const zoneDivider = containerWidth / 2;
        const zoneLeft = wrapper.dataset.type === 'text' ? 0 : zoneDivider;
        const zoneRight = wrapper.dataset.type === 'text' ? zoneDivider : containerWidth;

        if (newLeft < zoneLeft) newLeft = zoneLeft;
        if (newLeft + width > zoneRight) newLeft = zoneRight - width;
        if (newTop < 0) newTop = 0;
        if (newTop + height > containerHeight) newTop = containerHeight - height;

        wrapper.style.left = `${newLeft}px`;
        wrapper.style.top = `${newTop}px`;
      } 
      
      else if (isResizing) {
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.abs(dx) > movementThreshold || Math.abs(dy) > movementThreshold) changed = true;

        const totalRows = 10;
        const rowHeight = containerHeight / totalRows;

        // 限制高度比例只能是半小時的倍數：0.5格、1格、1.5格、2格
        const allowedMultipliers = [0.5, 1.0, 1.5, 2.0];
        const targetHeight = startHeight + dy;
        
        // 尋找最接近的格線倍率
        const closestMultiplier = allowedMultipliers.reduce((prev, curr) => {
          return Math.abs(curr * rowHeight - targetHeight) < Math.abs(prev * rowHeight - targetHeight) ? curr : prev;
        });

        const snappedHeight = closestMultiplier * rowHeight;
        let snappedWidth;

        const isText = wrapper.dataset.type === 'text';

        if (isText) {
          // 文字貼圖：寬度自由調整，高度階梯式吸附
          let newWidth = startWidth + dx;
          const minWidth = 40;
          const currentLeft = parseFloat(wrapper.style.left) || 0;
          const maxWidth = (containerWidth / 2) - currentLeft;
          if (newWidth < minWidth) newWidth = minWidth;
          if (newWidth > maxWidth) newWidth = maxWidth;
          snappedWidth = newWidth;
        } else {
          // 圖片貼圖：寬高依比例調整，高度階梯式吸附
          snappedWidth = snappedHeight / aspectRatio;
        }

        const currentLeft = parseFloat(wrapper.style.left) || 0;
        const currentTop = parseFloat(wrapper.style.top) || 0;

        const zoneRight = isText ? containerWidth / 2 : containerWidth;
        const availableWidth = zoneRight - currentLeft;
        if (!isText && snappedWidth > availableWidth) snappedWidth = availableWidth;

        // 邊界檢查與套用大小
        if (currentLeft + snappedWidth <= zoneRight && currentTop + snappedHeight <= containerHeight) {
          wrapper.style.width = `${snappedWidth}px`;
          wrapper.style.height = `${snappedHeight}px`;
        }
      }
    });

    // 全域 pointerup 結束拖曳與縮放
    const endInteraction = (e) => {
      const endedDrag = isDragging;
      const didMove = changed;
      if (isDragging) {
        isDragging = false;
        wrapper.classList.remove('active');
        try {
          wrapper.releasePointerCapture(e.pointerId);
        } catch(err) {}
      }
      if (isResizing) {
        isResizing = false;
        try {
          resizeHandle.releasePointerCapture(e.pointerId);
        } catch(err) {}
      }
      if (didMove && isTimelineInitialized) {
        saveToLocalStorage();
        changed = false;
      }

      // 在第二次沒有移動的點擊結束時立即開啟編輯器。
      // 這比 dblclick 更可靠，因為拖曳用的 Pointer Capture 有時會讓瀏覽器不送出 dblclick。
      if (endedDrag && !didMove && onDoubleActivate) {
        const now = performance.now();
        if (lastStationaryTapAt && now - lastStationaryTapAt <= 500) {
          if (stationaryTapTimer) clearTimeout(stationaryTapTimer);
          lastStationaryTapAt = 0;
          onDoubleActivate(e);
        } else {
          lastStationaryTapAt = now;
          if (stationaryTapTimer) clearTimeout(stationaryTapTimer);
          stationaryTapTimer = setTimeout(() => { lastStationaryTapAt = 0; }, 500);
        }
      }
    };

    wrapper.addEventListener('pointerup', endInteraction);
    wrapper.addEventListener('pointercancel', endInteraction);
    resizeHandle.addEventListener('pointerup', endInteraction);
    resizeHandle.addEventListener('pointercancel', endInteraction);
  }

  // 4.5 雙擊畫布空白處建立文字貼圖
  imagesContainer.addEventListener('dblclick', (e) => {
    if (!currentUser && !isGuestMode) return;
    if (e.target !== imagesContainer) return; // 確保點擊在空白背景上
    
    const rect = imagesContainer.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    // 只在左半部文字區建立文字卡片
    if (clickX >= imagesContainer.clientWidth / 2) return;
    const assignedSupervisor = document.getElementById('supervisorSelect')?.value ?? '鄒組長';
    createTextSticker("雙擊編輯工作內容", clickX, clickY, { supervisor: assignedSupervisor });
  });

  // 格式化日期時間（加入時分秒以防止重複檔名）
  function getFormattedTimestamp() {
    const now = new Date();
    const year = now.getFullYear();
    const month = (now.getMonth() + 1).toString().padStart(2, '0');
    const date = now.getDate().toString().padStart(2, '0');
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const seconds = now.getSeconds().toString().padStart(2, '0');
    return `${year}-${month}-${date}_${hours}-${minutes}-${seconds}`;
  }

  // 5. 資料備份與還原功能
  const btnExport = document.getElementById('btnExport');
  const btnImport = document.getElementById('btnImport');
  const importInput = document.getElementById('importInput');

  // 儲存目前所選日期的行程；日期切換時也會自動儲存。
  btnExport.addEventListener('click', () => {
    saveToLocalStorage();
    const originalText = btnExport.innerHTML;
    btnExport.innerHTML = '<span>已儲存</span>';
    setTimeout(() => { btnExport.innerHTML = originalText; }, 1200);
  });

  // 觸發選擇檔案視窗
  btnImport.addEventListener('click', () => {
    importInput.click();
  });

  // 處理檔案匯入載入
  importInput.addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const importedData = JSON.parse(e.target.result);
        if (!importedData.stickers || !Array.isArray(importedData.stickers)) {
          alert('匯入失敗：檔案格式不正確！');
          return;
        }

        // 清空當前貼圖
        imagesContainer.innerHTML = '';

        // 重新還原每一個貼圖
        importedData.stickers.forEach(sticker => {
          if (sticker.type === 'text') {
            createTextSticker(sticker.text, parseFloat(sticker.left) || 0, parseFloat(sticker.top) || 0, {
              supervisor: sticker.supervisor || '',
              width: sticker.width,
              height: sticker.height,
              left: sticker.left,
              top: sticker.top,
              completed: sticker.completed || false,
              title: sticker.title || sticker.text,
              documentDate: selectedDate,
              scheduleDate: selectedDate,
              urgency: sticker.urgency || 'normal'
            });
          } else {
            createSticker(sticker.src, {
              width: sticker.width,
              height: sticker.height,
              left: sticker.left,
              top: sticker.top,
              completed: sticker.completed || false,
              note: sticker.note || '',
              scheduleDate: selectedDate
            });
          }
        });

        // 還原開關狀態
        if (importedData.hasOwnProperty('workHoursEnabled')) {
          const workHoursToggle = document.getElementById('workHoursToggle');
          if (workHoursToggle) {
            workHoursToggle.checked = importedData.workHoursEnabled;
          }
        } else {
          const workHoursToggle = document.getElementById('workHoursToggle');
          if (workHoursToggle) {
            workHoursToggle.checked = true; // 預設開啟
          }
        }

        // 還原上班時間設定
        if (importedData.workStartTime) {
          setWorkStartTime(importedData.workStartTime); // 改為呼叫自訂時間設定函式
        }

        const supervisorSelect = document.getElementById('supervisorSelect');
        if (supervisorSelect && Object.prototype.hasOwnProperty.call(importedData, 'supervisor')) {
          supervisorSelect.value = importedData.supervisor;
          supervisorSelect.dispatchEvent(new Event('change'));
        }

        updateWorkRange();
        updateTaskProgress();
        saveToLocalStorage();

      } catch (err) {
        alert('解析檔案失敗，請確認檔案格式是否正確！');
      }
      
      // 重設 input value 以允許重複匯入相同檔案
      importInput.value = '';
    };

    reader.readAsText(file);
  });

  // 5.5. 截圖功能 (使用 html2canvas 匯出時間軸為圖片)
  const btnCapture = document.getElementById('btnCapture');
  btnCapture.addEventListener('click', () => {
    const timelineCanvas = document.getElementById('timelineCanvas');
    if (!timelineCanvas) return;

    // 改變按鈕狀態以增強回饋
    const originalText = btnCapture.innerHTML;
    btnCapture.innerHTML = '⚡ 正在匯出圖片...';
    btnCapture.style.pointerEvents = 'none';

    // 使用 html2canvas 進行畫布截圖，使用 2x 縮放確保文字清晰
    html2canvas(timelineCanvas, {
      backgroundColor: '#0b0f19', // 設定與網頁一致的暗背景底色
      scale: 2,                  // 2x 縮放提高圖片解析度與清晰度
      logging: false,
      useCORS: true,
      allowTaint: true
    }).then(canvas => {
      const url = canvas.toDataURL('image/png');
      
      const a = document.createElement('a');
      a.href = url;
      const timestamp = getFormattedTimestamp();
      a.download = `daily_schedule_${timestamp}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      // 還原按鈕
      btnCapture.innerHTML = originalText;
      btnCapture.style.pointerEvents = 'auto';
    }).catch(err => {
      console.error(err);
      alert('匯出圖片時發生錯誤！');
      btnCapture.innerHTML = originalText;
      btnCapture.style.pointerEvents = 'auto';
    });
  });

  // 6. 即時時間更新與時間線定位
  const currentDateText = document.getElementById('currentDateText');
  const currentTimeText = document.getElementById('currentTimeText');
  const currentTimeLine = document.getElementById('currentTimeLine');
  const toolbarDateInput = document.getElementById('toolbarDateInput');
  const textColorPicker = document.getElementById('textColorPicker');
  const btnManageTasks = document.getElementById('btnManageTasks');
  const toolbarTaskCount = document.getElementById('toolbarTaskCount');
  const taskManagerBackdrop = document.getElementById('taskManagerBackdrop');
  const taskManagerList = document.getElementById('taskManagerList');
  const btnCloseTaskManager = document.getElementById('btnCloseTaskManager');
  // 所有事項讀寫唯一依據：目前使用者在行事曆選取的 YYYY-MM-DD 日期。
  let selectedDate = localStorage.getItem('timeline_selected_date') || '';

  function normalizeDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : new Date().toISOString().slice(0, 10);
  }

  if (toolbarDateInput) {
    selectedDate = normalizeDate(selectedDate);
    toolbarDateInput.value = selectedDate;
    toolbarDateInput.addEventListener('change', () => {
      // 先寫入原日期，避免使用者切換日期時遺失尚未按下儲存的修改。
      if (isTimelineInitialized) saveToLocalStorage();
      renderTasks(toolbarDateInput.value);
    });
  }

  function applyTextColor(color) {
    document.querySelectorAll('.text-sticker-content').forEach((content) => {
      content.style.setProperty('--sticker-text-color', color);
    });
    if (textColorPicker) textColorPicker.value = color;
    if (!isGuestMode) localStorage.setItem('timeline_text_color', color);
  }

  if (textColorPicker) textColorPicker.addEventListener('input', () => applyTextColor(textColorPicker.value));
  applyTextColor(localStorage.getItem('timeline_text_color') || '#5b4032');

  function refreshTaskManager() {
    const textTasks = Array.from(imagesContainer.querySelectorAll('.sticker-wrapper[data-type="text"]'));
    if (toolbarTaskCount) toolbarTaskCount.textContent = String(textTasks.length);
    if (!taskManagerList) return;
    taskManagerList.innerHTML = '';
    if (!textTasks.length) {
      taskManagerList.innerHTML = '<p class="task-manager-empty">目前沒有文字事項</p>';
      return;
    }
    textTasks.forEach((task) => {
      const content = task.querySelector('.text-sticker-content');
      const item = document.createElement('div');
      item.className = `task-manager-item${task.classList.contains('completed') ? ' done' : ''}`;
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.className = 'task-manager-toggle';
      toggle.checked = task.classList.contains('completed');
      toggle.addEventListener('change', () => {
        task.classList.toggle('completed', toggle.checked);
        updateTaskProgress();
        saveToLocalStorage();
        refreshTaskManager();
      });
      const label = document.createElement('button');
      label.type = 'button';
      label.className = 'task-manager-text';
      label.textContent = content?.dataset.rawText || content?.textContent || '未命名事項';
      label.addEventListener('click', () => {
        task.scrollIntoView({ behavior: 'smooth', block: 'center' });
        task.classList.add('active');
        setTimeout(() => task.classList.remove('active'), 900);
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'task-manager-delete';
      remove.textContent = '×';
      remove.setAttribute('aria-label', '刪除事項');
      remove.addEventListener('click', () => {
        const taskTitle = content?.dataset.rawText || '未命名事項';
        if (!confirm(`確定要刪除事項「${taskTitle}」嗎？`)) return;
        const parent = task.parentNode;
        const nextSibling = task.nextSibling;
        task.remove();
        updateTaskProgress();
        saveToLocalStorage();
        refreshTaskManager();
        setUndoAction('事項已刪除', () => {
          parent.insertBefore(task, nextSibling);
          updateTaskProgress();
          saveToLocalStorage();
          refreshTaskManager();
        });
      });
      item.append(toggle, label, remove);
      taskManagerList.appendChild(item);
    });
  }

  // 日期切換的唯一渲染入口：先清空舊 DOM，再只載入 selectedDate 的事項。
  function renderTasks(date) {
    selectedDate = normalizeDate(date);
    if (toolbarDateInput) toolbarDateInput.value = selectedDate;
    if (!isGuestMode) localStorage.setItem('timeline_selected_date', selectedDate);

    isLoadingFromStorage = true;
    imagesContainer.innerHTML = '';
    updateTaskProgress();
    refreshTaskManager();
    isLoadingFromStorage = false;

    loadFromLocalStorage();
    updateTime();
  }

  if (btnManageTasks && taskManagerBackdrop) {
    btnManageTasks.addEventListener('click', () => {
      refreshTaskManager();
      taskManagerBackdrop.style.display = 'grid';
    });
    btnCloseTaskManager.addEventListener('click', () => { taskManagerBackdrop.style.display = 'none'; });
    taskManagerBackdrop.addEventListener('click', (event) => {
      if (event.target === taskManagerBackdrop) taskManagerBackdrop.style.display = 'none';
    });
  }

  function updateTime() {
    const now = new Date();
    const displayDate = selectedDate ? new Date(`${selectedDate}T00:00:00`) : now;

    // 更新左側的日期和時間文字
    const year = displayDate.getFullYear();
    const month = displayDate.getMonth() + 1;
    const date = displayDate.getDate();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const timeStringWithoutSeconds = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;

    // 取得英文星期名稱
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayName = days[displayDate.getDay()];
    
    currentDateText.textContent = `${year}-${month}-${date} ${dayName}`;
    currentTimeText.textContent = timeStringWithoutSeconds;

    // 更新右側時間軸的虛線位置 (08:00 - 18:00)
    const hourDecimal = hours + minutes / 60 + now.getSeconds() / 3600;

    if (hourDecimal >= startTime && hourDecimal <= endTime) {
      // 算出在時間軸高度中的絕對像素高度
      const totalRows = 10;
      const canvasHeight = imagesContainer.clientHeight;
      const rowHeight = canvasHeight / totalRows;

      const y = (hourDecimal - startTime) * rowHeight;
      
      currentTimeLine.style.top = `${y}px`;
      currentTimeLine.style.display = 'flex';
    } else {
      // 超出 08:00 - 18:00 區段則隱藏虛線
      currentTimeLine.style.display = 'none';
    }
  }

  // 7. 客製化極簡手動時間輸入框邏輯與右側工作區段定位
  const workStartTimeInput = document.getElementById('workStartTimeInput');
  const workEndText = document.getElementById('workEndText');
  const workRangeOverlay = document.getElementById('workRangeOverlay');
  const workHoursToggle = document.getElementById('workHoursToggle');
  const supervisorSelect = document.getElementById('supervisorSelect');

  // 目前時間值，預設為 08:00
  let currentWorkStartTime = '08:00';

  // 設定上班時間 (由手動輸入驗證成功後觸發)
  function setWorkStartTime(timeStr) {
    currentWorkStartTime = timeStr;
    if (workStartTimeInput && workStartTimeInput.value !== timeStr) {
      workStartTimeInput.value = timeStr;
    }
    updateWorkRange();
    if (isTimelineInitialized) saveToLocalStorage();
  }

  // 驗證並套用手動輸入的時間 (防呆機制)
  function validateAndApplyInputTime() {
    if (!workStartTimeInput) return;
    let val = workStartTimeInput.value.trim();

    // 正則表達式防呆：接受 H:M, HH:M, H:MM, HH:MM 格式，並自動轉換成標準的 HH:MM
    const timeRegex = /^([0-1]?[0-9]|2[0-3])[:：]([0-5]?[0-9])$/;
    const match = val.match(timeRegex);

    if (match) {
      const h = parseInt(match[1]).toString().padStart(2, '0');
      const m = parseInt(match[2]).toString().padStart(2, '0');
      const formattedTime = `${h}:${m}`;
      setWorkStartTime(formattedTime);
    } else {
      // 格式不正確則還原為上一次儲存的合法時間
      workStartTimeInput.value = currentWorkStartTime;
    }
  }

  // 綁定手動輸入事件
  if (workStartTimeInput) {
    // 限制只允許輸入數字、冒號
    workStartTimeInput.addEventListener('keypress', (e) => {
      if (!/[0-9:：]/.test(e.key)) {
        e.preventDefault();
      }
    });

    workStartTimeInput.addEventListener('blur', validateAndApplyInputTime);

    workStartTimeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        workStartTimeInput.blur(); // 觸發 blur 進行驗證與套用
      }
    });
  }

  if (supervisorSelect) {
    const supervisorStatus = document.getElementById('supervisorStatus');
    const updateSupervisorStatus = () => {
      if (supervisorStatus) supervisorStatus.textContent = supervisorSelect.value ? '已選擇' : '未指定';
    };
    updateSupervisorStatus();
    supervisorSelect.addEventListener('change', () => {
      updateSupervisorStatus();
      if (isTimelineInitialized) saveToLocalStorage();
    });
  }

  function updateWorkRange() {
    // 開關控制：關閉則隱藏時間軸區域
    if (workHoursToggle && !workHoursToggle.checked) {
      workRangeOverlay.style.display = 'none';
    } else {
      workRangeOverlay.style.display = 'block';
    }

    const startTimeStr = currentWorkStartTime;
    const [startH, startM] = startTimeStr.split(':').map(Number);
    const startDecimal = startH + startM / 60;

    // 計算下班時間 (+9小時)
    const endH = (startH + 9) % 24;
    const endTimeStr = `${endH.toString().padStart(2, '0')}:${startM.toString().padStart(2, '0')}`;
    workEndText.textContent = endTimeStr;

    // 定位右側時間軸工作區間
    const totalRows = 10;
    const canvasHeight = imagesContainer.clientHeight;
    if (canvasHeight === 0) {
      setTimeout(updateWorkRange, 100);
      return;
    }
    const rowHeight = canvasHeight / totalRows;

    // 起始位置 (y) 與高度 (9小時的列高)
    const topY = (startDecimal - startTime) * rowHeight;
    const heightY = 9 * rowHeight;

    workRangeOverlay.style.top = `${topY}px`;
    workRangeOverlay.style.height = `${heightY}px`;
  }

  // 8. 任務數量與進度條動態統計功能 (結合絲滑奔跑小人動態)
  function updateTaskProgress() {
    const wrappers = imagesContainer.querySelectorAll('.sticker-wrapper');
    const total = wrappers.length;
    const completed = imagesContainer.querySelectorAll('.sticker-wrapper.completed').length;
    if (toolbarTaskCount) {
      toolbarTaskCount.textContent = String(imagesContainer.querySelectorAll('.sticker-wrapper[data-type="text"]').length);
    }

    const completedTasksText = document.getElementById('completedTasksText');
    const totalTasksText = document.getElementById('totalTasksText');
    const progressBarFill = document.getElementById('progressBarFill');
    const progressRunnerContainer = document.getElementById('progressRunnerContainer');
    const progressGoalDoor = document.getElementById('progressGoalDoor');
    const runnerBubbleText = document.getElementById('runnerBubbleText');

    if (completedTasksText) completedTasksText.textContent = completed;
    if (totalTasksText) totalTasksText.textContent = total;
    
    const percent = total > 0 ? (completed / total) * 100 : 0;

    if (progressBarFill) {
      progressBarFill.style.width = `${percent}%`;
    }

    // 更新氣泡文字內容
    if (runnerBubbleText) {
      if (total === 0) {
        runnerBubbleText.textContent = '0/0';
      } else if (percent === 100) {
        runnerBubbleText.textContent = '下班！';
      } else {
        runnerBubbleText.textContent = `${completed}/${total}`;
      }
    }

    // 奔跑小人邏輯
    if (progressRunnerContainer) {
      // 小人位置與進度條百分比同步
      progressRunnerContainer.style.left = `${percent}%`;

      if (total === 0) {
        // 沒有任何任務時，小人安靜站在起點，不發光、不跑步
        progressRunnerContainer.className = 'progress-runner-container';
        if (progressGoalDoor) progressGoalDoor.className = 'progress-goal-door';
      } else if (percent === 100) {
        // 100% 任務完成：小人衝進大門，轉為勝利歡呼姿態，大門亮起溫暖綠光！
        progressRunnerContainer.className = 'progress-runner-container victory';
        if (progressGoalDoor) progressGoalDoor.className = 'progress-goal-door glow';
      } else {
        // 任務進行中：小人開心地在進度條上原地奔跑，雙手雙腳規律擺動！
        progressRunnerContainer.className = 'progress-runner-container running';
        if (progressGoalDoor) progressGoalDoor.className = 'progress-goal-door';
      }
    }
  }

  // 監聽變動與視窗縮放
  if (workHoursToggle) {
    workHoursToggle.addEventListener('change', () => {
      updateWorkRange();
      if (isTimelineInitialized) saveToLocalStorage();
    });
  }
  window.addEventListener('resize', () => {
    updateWorkRange();
    updateTaskProgress();
  });

  // 9. 依日期本地儲存 (Autosave) 與重置功能
  function getScheduleStorageKey() {
    const dateKey = selectedDate || toolbarDateInput?.value || new Date().toISOString().slice(0, 10);
    return `timeline_schedule_${dateKey}`;
  }

  function saveToLocalStorage() {
    if (isLoadingFromStorage) return; // 正在還原載入中時，絕對不進行存檔覆蓋
    const stickersData = [];
    const wrappers = imagesContainer.querySelectorAll('.sticker-wrapper');
    const containerWidth = imagesContainer.clientWidth;
    const containerHeight = imagesContainer.clientHeight;

    if (containerWidth === 0 || containerHeight === 0) return;

    wrappers.forEach(wrapper => {
      const type = wrapper.dataset.type || 'image';
      const completed = wrapper.classList.contains('completed');

      const leftPx = parseFloat(wrapper.style.left) || 0;
      const topPx = parseFloat(wrapper.style.top) || 0;
      const widthPx = parseFloat(wrapper.style.width) || 0;
      const heightPx = parseFloat(wrapper.style.height) || 0;

      // 轉換成相對於容器的百分比數值儲存，以確保視窗改變時位置與尺寸不偏移
      const leftPct = leftPx / containerWidth;
      const topPct = topPx / containerHeight;
      const widthPct = widthPx / containerWidth;
      const heightPct = heightPx / containerHeight;

      if (type === 'image') {
        const img = wrapper.querySelector('img');
        stickersData.push({
          id: wrapper.dataset.taskId,
          type: 'image',
          src: img.src,
          note: wrapper.dataset.note || '',
          scheduleDate: wrapper.dataset.scheduleDate || selectedDate,
          leftPct: leftPct,
          topPct: topPct,
          widthPct: widthPct,
          heightPct: heightPct,
          completed: completed
        });
      } else if (type === 'text') {
        const content = wrapper.querySelector('.text-sticker-content');
        stickersData.push({
          id: wrapper.dataset.taskId,
          type: 'text',
          text: content ? (content.dataset.rawText || content.textContent) : '',
          supervisor: wrapper.dataset.supervisor || '',
          title: content?.dataset.rawText || '',
          documentDate: content?.dataset.documentDate || '',
          urgency: content?.dataset.urgency || 'normal',
          scheduleDate: wrapper.dataset.scheduleDate || selectedDate,
          leftPct: leftPct,
          topPct: topPct,
          widthPct: widthPct,
          heightPct: heightPct,
          completed: completed
        });
      }
    });

    const backupData = {
      version: 1.4,
      timestamp: new Date().toISOString(),
      workHoursEnabled: workHoursToggle ? workHoursToggle.checked : true,
      workStartTime: currentWorkStartTime, // 改為儲存自訂時間狀態
      supervisor: supervisorSelect ? supervisorSelect.value : '鄒組長',
      stickers: stickersData
    };

    if (isGuestMode) {
      // 訪客資料僅保留在目前頁面的記憶體，絕不寫入瀏覽器或雲端儲存空間。
      guestSchedules.set(selectedDate, structuredClone(backupData));
      return;
    }

    syncScheduleToFirestore(backupData);
  }

  async function syncScheduleToFirestore(backupData) {
    if (!currentUser || !db) return;
    try {
      const batch = writeBatch(db);
      const currentIds = new Set(backupData.stickers.map((sticker) => sticker.id));
      backupData.stickers.forEach((sticker) => {
        const taskRef = doc(db, 'tasks', sticker.id);
        const task = {
          id: sticker.id,
          uid: currentUser.uid,
          date: selectedDate,
          text: sticker.text || sticker.note || '',
          completed: Boolean(sticker.completed),
          type: sticker.type,
          sticker,
          updatedAt: serverTimestamp()
        };
        if (!loadedTaskIds.has(sticker.id)) task.createdAt = serverTimestamp();
        batch.set(taskRef, task, { merge: true });
      });
      loadedTaskIds.forEach((id) => {
        if (!currentIds.has(id)) batch.delete(doc(db, 'tasks', id));
      });
      await batch.commit();
    } catch (error) {
      console.error('Firestore 同步失敗：', error);
      alert(`雲端同步失敗：${error.message}`);
    }
  }

  function loadFromLocalStorage() {
    if (isGuestMode) {
      if (unsubscribeTasks) {
        unsubscribeTasks();
        unsubscribeTasks = null;
      }
      loadedTaskIds = new Set();
      renderScheduleFromCache();
      return;
    }
    if (!currentUser || !db) {
      imagesContainer.innerHTML = '';
      updateTaskProgress();
      refreshTaskManager();
      return;
    }
    if (unsubscribeTasks) unsubscribeTasks();
    const tasksQuery = query(
      collection(db, 'tasks'),
      where('uid', '==', currentUser.uid),
      where('date', '==', selectedDate)
    );
    unsubscribeTasks = onSnapshot(tasksQuery, (snapshot) => {
      loadedTaskIds = new Set(snapshot.docs.map((item) => item.id));
      const cache = {
        version: 2,
        stickers: snapshot.docs.map((item) => ({ id: item.id, ...item.data().sticker }))
      };
      localStorage.setItem(getScheduleStorageKey(), JSON.stringify(cache));
      renderScheduleFromCache();
    }, (error) => {
      console.error('Firestore 讀取失敗：', error);
      imagesContainer.innerHTML = '';
      updateTaskProgress();
    });
  }

  function renderScheduleFromCache(loadVersion = null) {
    if (loadVersion === null) {
      scheduleLoadVersion += 1;
      loadVersion = scheduleLoadVersion;
    }
    if (loadVersion !== scheduleLoadVersion) return;

    const dateToRender = selectedDate || toolbarDateInput?.value || '';
    const scheduleKey = getScheduleStorageKey();
    const guestData = guestSchedules.get(dateToRender);
    let savedDataStr = isGuestMode
      ? (guestData ? JSON.stringify(guestData) : '')
      : localStorage.getItem(scheduleKey);

    // 僅在首次升級時，將舊版單一行程搬到目前選取的日期，避免影響其他日期。
    if (!isGuestMode && !savedDataStr && !localStorage.getItem('timeline_daily_schedule_migrated')) {
      const legacyData = localStorage.getItem('timeline_schedule_autosave');
      if (legacyData) {
        savedDataStr = legacyData;
        localStorage.setItem(scheduleKey, legacyData);
      }
      localStorage.setItem('timeline_daily_schedule_migrated', 'true');
    }

    if (!savedDataStr) {
      // 新日期沒有資料時顯示空白行程，而不是沿用前一天的貼圖。
      isLoadingFromStorage = true;
      imagesContainer.innerHTML = '';
      isLoadingFromStorage = false;
      isTimelineInitialized = true;
      updateWorkRange();
      updateTaskProgress();
      return;
    }

    const containerWidth = imagesContainer.clientWidth;
    const containerHeight = imagesContainer.clientHeight;

    // 如果容器尚未渲染好（尺寸為 0），則延遲 100ms 再載入，確保能精確算出像素定位
    if (containerWidth === 0 || containerHeight === 0) {
      setTimeout(() => renderScheduleFromCache(loadVersion), 100);
      return;
    }

    isLoadingFromStorage = true; // 標記開始還原載入中
    try {
      const importedData = JSON.parse(savedDataStr);
      if (!importedData.stickers || !Array.isArray(importedData.stickers)) {
        isLoadingFromStorage = false;
        isTimelineInitialized = true;
        return;
      }

      // 清空當前貼圖
      imagesContainer.innerHTML = '';

      // 還原貼圖
      importedData.stickers
        .filter((sticker) => {
          // 舊資料沒有 scheduleDate 時，以文字卡本身的日期判斷；仍沒有日期才視為目前儲存鍵的資料。
          const itemDate = sticker.scheduleDate || sticker.documentDate || dateToRender;
          return itemDate === dateToRender;
        })
        .forEach(sticker => {
        // 相容舊版本備份（舊版以 width, height, left, top 絕對 px 字串儲存）
        let leftPx, topPx, widthPx, heightPx;
        
        if (sticker.hasOwnProperty('leftPct')) {
          leftPx = sticker.leftPct * containerWidth;
          topPx = sticker.topPct * containerHeight;
          widthPx = sticker.widthPct * containerWidth;
          heightPx = sticker.heightPct * containerHeight;
        } else {
          leftPx = parseFloat(sticker.left) || 0;
          topPx = parseFloat(sticker.top) || 0;
          widthPx = parseFloat(sticker.width) || 0;
          heightPx = parseFloat(sticker.height) || 0;
        }

        const statePayload = {
          id: sticker.id,
          width: `${widthPx}px`,
          height: `${heightPx}px`,
          left: `${leftPx}px`,
          top: `${topPx}px`,
          completed: sticker.completed || false,
          scheduleDate: sticker.scheduleDate || sticker.documentDate || dateToRender,
          loadVersion
        };

        if (sticker.type === 'text') {
          createTextSticker(sticker.text, leftPx, topPx, {
            ...statePayload,
            supervisor: sticker.supervisor || '',
            title: sticker.title || sticker.text,
            documentDate: statePayload.scheduleDate,
            urgency: sticker.urgency || 'normal'
          });
        } else {
          createSticker(sticker.src, { ...statePayload, note: sticker.note || '' });
        }
      });

      // 還原工作時間與開關
      if (importedData.hasOwnProperty('workHoursEnabled') && workHoursToggle) {
        workHoursToggle.checked = importedData.workHoursEnabled;
      }
      if (importedData.workStartTime) {
        setWorkStartTime(importedData.workStartTime); // 使用自訂時間設定還原
      }
      if (supervisorSelect && Object.prototype.hasOwnProperty.call(importedData, 'supervisor')) {
        supervisorSelect.value = importedData.supervisor;
        supervisorSelect.dispatchEvent(new Event('change'));
      }
    } catch (err) {
      console.error('自動還原進度失敗：', err);
    } finally {
      isLoadingFromStorage = false; // 還原完成，重置標記，恢復正常 Autosave 功能
      isTimelineInitialized = true; // 標記時間軸完全載入並初始化完成，隨後的手動拖曳才會觸發存檔
      updateWorkRange();
      updateTaskProgress();
    }
  }

  // 重置時間軸按鈕
  const btnReset = document.getElementById('btnReset');
  if (btnReset) {
    btnReset.addEventListener('click', () => {
      if (confirm('確定要清空時間軸上的所有貼圖與卡片嗎？清空後仍可使用「復原刪除」恢復。')) {
        const deletedItems = Array.from(imagesContainer.children);
        deletedItems.forEach((item) => item.remove());
        updateTaskProgress();
        saveToLocalStorage();
        refreshTaskManager();
        setUndoAction('時間軸已清空', () => {
          deletedItems.forEach((item) => imagesContainer.appendChild(item));
          updateTaskProgress();
          saveToLocalStorage();
          refreshTaskManager();
        });
      }
    });
  }

  // === 10. Gemini AI 報告一體化控制座邏輯 ===
  const btnAiSettingsTrigger = document.getElementById('btnAiSettingsTrigger');
  const aiSettingsInlinePanel = document.getElementById('aiSettingsInlinePanel');
  const apiKeyInput = document.getElementById('apiKeyInput');
  const aiModelSelect = document.getElementById('aiModelSelect');
  const discordWebhookInput = document.getElementById('discordWebhookInput');
  // 這兩個模型可直接使用 Google AI Studio 的免費 Gemini API Key，且支援圖片輸入。
  const freeGeminiModels = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
  const defaultGeminiModel = 'gemini-3.5-flash-lite';

  // 載入已儲存的 API Key、模型與 Discord Webhook URL
  const savedApiKey = localStorage.getItem('gemini_api_key');
  if (savedApiKey) {
    apiKeyInput.value = savedApiKey;
  }
  const savedModel = localStorage.getItem('gemini_model');
  if (aiModelSelect) {
    // 舊版曾儲存已淘汰或需付費的模型時，改回免費預設，避免直接呼叫失敗。
    const modelToUse = freeGeminiModels.includes(savedModel) ? savedModel : defaultGeminiModel;
    aiModelSelect.value = modelToUse;
    if (savedModel !== modelToUse) {
      localStorage.setItem('gemini_model', modelToUse);
    }
  }
  const savedDiscordWebhook = localStorage.getItem('discord_webhook_url');
  if (savedDiscordWebhook && discordWebhookInput) {
    discordWebhookInput.value = savedDiscordWebhook;
  }

  // 齒輪按鈕點擊：就地滑動展開/收合設定面板
  if (btnAiSettingsTrigger && aiSettingsInlinePanel) {
    btnAiSettingsTrigger.addEventListener('click', () => {
      const isExpanded = aiSettingsInlinePanel.style.display !== 'none';
      if (isExpanded) {
        aiSettingsInlinePanel.style.display = 'none';
        btnAiSettingsTrigger.classList.remove('active');
      } else {
        // 收合使用說明面板以節省空間
        if (tipsBody && tipsHeader) {
          tipsBody.style.display = 'none';
          tipsHeader.classList.remove('expanded');
        }
        aiSettingsInlinePanel.style.display = 'flex';
        btnAiSettingsTrigger.classList.add('active');
      }
    });
  }

  // 摺疊使用說明面板 (整合手風琴 Accordion 互斥效果)
  const tipsHeader = document.getElementById('tipsHeader');
  const tipsBody = document.getElementById('tipsBody');
  if (tipsHeader && tipsBody) {
    tipsHeader.addEventListener('click', () => {
      const isExpanded = tipsBody.style.display !== 'none';
      if (isExpanded) {
        tipsBody.style.display = 'none';
        tipsHeader.classList.remove('expanded');
      } else {
        // 先收合底部的 AI 設定面板
        if (aiSettingsInlinePanel && btnAiSettingsTrigger) {
          aiSettingsInlinePanel.style.display = 'none';
          btnAiSettingsTrigger.classList.remove('active');
        }
        tipsBody.style.display = 'flex';
        tipsHeader.classList.add('expanded');
      }
    });
  }

  // 儲存 API Key
  if (apiKeyInput) {
    apiKeyInput.addEventListener('input', () => {
      if (!isGuestMode) localStorage.setItem('gemini_api_key', apiKeyInput.value.trim());
    });
  }

  // 儲存選擇的模型
  if (aiModelSelect) {
    aiModelSelect.addEventListener('change', () => {
      if (!isGuestMode) localStorage.setItem('gemini_model', aiModelSelect.value);
    });
  }

  // 儲存 Discord Webhook URL
  if (discordWebhookInput) {
    discordWebhookInput.addEventListener('input', () => {
      if (!isGuestMode) localStorage.setItem('discord_webhook_url', discordWebhookInput.value.trim());
    });
  }

  // 彈出視窗控制
  const aiModalBackdrop = document.getElementById('aiModalBackdrop');
  const btnAiReport = document.getElementById('btnAiReport');
  const btnCloseModal = document.getElementById('btnCloseModal');
  const btnCloseReport = document.getElementById('btnCloseReport');
  const btnCopyReport = document.getElementById('btnCopyReport');
  const btnDiscordPublish = document.getElementById('btnDiscordPublish');
  const aiLoading = document.getElementById('aiLoading');
  const aiReportArea = document.getElementById('aiReportArea');

  function showModal() {
    if (aiModalBackdrop) {
      aiModalBackdrop.style.display = 'flex';
      document.body.style.overflow = 'hidden';
    }
  }

  function hideModal() {
    if (aiModalBackdrop) {
      aiModalBackdrop.style.display = 'none';
      document.body.style.overflow = '';
    }
  }

  if (btnCloseModal) btnCloseModal.addEventListener('click', hideModal);
  if (btnCloseReport) btnCloseReport.addEventListener('click', hideModal);

  if (btnCopyReport && aiReportArea) {
    btnCopyReport.addEventListener('click', () => {
      const reportText = aiReportArea.textContent;
      if (!reportText) return;
      navigator.clipboard.writeText(reportText).then(() => {
        const originalText = btnCopyReport.innerHTML;
        btnCopyReport.innerHTML = '✅ 複製成功！';
        setTimeout(() => {
          btnCopyReport.innerHTML = originalText;
        }, 2000);
      }).catch(err => {
        alert('複製失敗，請手動複製！');
      });
    });
  }

  // Discord 手動發布邏輯
  if (btnDiscordPublish && aiReportArea) {
    btnDiscordPublish.addEventListener('click', async () => {
      const webhookUrl = discordWebhookInput ? discordWebhookInput.value.trim() : '';
      if (!webhookUrl) {
        alert('請先點擊按鈕旁的齒輪，輸入您的 Discord Webhook URL！');
        if (aiSettingsInlinePanel && btnAiSettingsTrigger) {
          aiSettingsInlinePanel.style.display = 'flex';
          btnAiSettingsTrigger.classList.add('active');
        }
        if (discordWebhookInput) discordWebhookInput.focus();
        return;
      }

      const reportText = aiReportArea.textContent;
      if (!reportText) {
        alert('沒有可發布的報告內容！');
        return;
      }

      // Discord webhook 內容限制 2000 個字元
      if (reportText.length > 2000) {
        if (!confirm(`報告字數為 ${reportText.length} 字，超過 Discord 的 2000 字限制。是否自動截斷後發送？`)) {
          return;
        }
      }

      const originalText = btnDiscordPublish.innerHTML;
      btnDiscordPublish.disabled = true;
      btnDiscordPublish.innerHTML = '⏳ 發送中...';

      try {
        const payloadText = reportText.length > 2000 ? reportText.slice(0, 1990) + '...' : reportText;
        const response = await fetch(webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            content: payloadText
          })
        });

        if (!response.ok) {
          throw new Error(`HTTP 錯誤！狀態碼：${response.status}`);
        }

        btnDiscordPublish.innerHTML = '✅ 發送成功！';
        setTimeout(() => {
          btnDiscordPublish.innerHTML = originalText;
          btnDiscordPublish.disabled = false;
        }, 2000);
      } catch (err) {
        console.error('發送至 Discord 失敗：', err);
        alert(`發送失敗，請確認 Webhook URL 是否正確！\n錯誤訊息：${err.message}`);
        btnDiscordPublish.innerHTML = originalText;
        btnDiscordPublish.disabled = false;
      }
    });
  }

  if (btnAiReport) {
    btnAiReport.addEventListener('click', async () => {
      const apiKey = apiKeyInput ? apiKeyInput.value.trim() : '';
      if (!apiKey) {
        alert('請先點擊按鈕旁的齒輪，輸入您的 Gemini API Key！');
        if (aiSettingsInlinePanel && btnAiSettingsTrigger) {
          aiSettingsInlinePanel.style.display = 'flex';
          btnAiSettingsTrigger.classList.add('active');
        }
        if (apiKeyInput) apiKeyInput.focus();
        return;
      }

      // 收集並依時間（Top 位置）排序貼圖
      const wrappers = Array.from(imagesContainer.querySelectorAll('.sticker-wrapper'));
      if (wrappers.length === 0) {
        alert('時間軸上沒有任何工作項目，請先貼上圖片或新增文字卡片！');
        return;
      }

      // 依據 top 像素值由小到大（時間先到後）排序
      wrappers.sort((a, b) => {
        const topA = parseFloat(a.style.top) || 0;
        const topB = parseFloat(b.style.top) || 0;
        return topA - topB;
      });

      showModal();
      if (aiLoading) aiLoading.style.display = 'flex';
      if (aiReportArea) {
        aiReportArea.style.display = 'none';
        aiReportArea.textContent = '';
      }
      if (btnCopyReport) btnCopyReport.style.display = 'none';
      if (btnDiscordPublish) btnDiscordPublish.style.display = 'none';

      const selectedModelName = aiModelSelect ? aiModelSelect.value : defaultGeminiModel;
      const selectedSupervisor = supervisorSelect ? supervisorSelect.value : '鄒組長';
      const supervisorPrompt = selectedSupervisor
        ? `本日報的呈報主管是「${selectedSupervisor}」，請在日報開頭標示「呈報主管：${selectedSupervisor}」。`
        : '本日報未指定呈報主管，不要在日報中加入呈報主管欄位。';

      try {
        const totalRows = 10;
        const canvasHeight = imagesContainer.clientHeight;
        const rowHeight = canvasHeight / totalRows;

        // 構建 Gemini API 請求的 parts
        const parts = [
          {
            text: `您是一位專業的高階行政助理與專案經理。以下是用戶今天在直式時間軸排程網頁上放置的工作項目（已按時間順序從早到晚排序）。
其中包含「文字卡片內容」與「螢幕截圖（Slack/Discord等對話或工作內容的截圖圖片）」。

請仔細閱讀所有提供的文字內容，並透過您強大的視覺多模態能力，辨識並理解每一張工作截圖中的內容（包含對話人、提及的問題、對話時間點等）。
最後為用戶整理出一份精緻、專業、條理分明且精簡的工作日報。${supervisorPrompt}

格式要求：
1. 日報應按時間順序排列。
2. 每項工作請以「HH:MM [工作簡化摘要]」為標題（例如：10:00 處理動作美術工單權限），並在下方提供 1-2 句簡單扼要的細節說明。
3. 語氣要專業、簡潔、主動積極，使用第三人稱或專案經理口吻。
4. 請使用繁體中文（台灣地區常用語）撰寫。

以下是時間軸的資料：\n`
          }
        ];

        wrappers.forEach((wrapper, index) => {
          const type = wrapper.dataset.type || 'image';
          const completed = wrapper.classList.contains('completed');
          const y = parseFloat(wrapper.style.top) || 0;
          
          // 換算時間
          const timeDecimal = startTime + (y / rowHeight);
          const hour = Math.floor(timeDecimal);
          const min = Math.round((timeDecimal - hour) * 60);
          const timeString = `${hour.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
          const statusText = completed ? '【已完成】' : '【進行中】';

          if (type === 'text') {
            const content = wrapper.querySelector('.text-sticker-content');
            const rawText = content ? (content.dataset.rawText || content.textContent) : '';
            const assignedBy = wrapper.dataset.supervisor || selectedSupervisor || '未指定';
            parts.push({
              text: `\n[項目 ${index + 1}] (${statusText})\n時間：${timeString}\n主管指派：${assignedBy}\n類型：文字卡片\n內容：${rawText}\n`
            });
          } else {
            const img = wrapper.querySelector('img');
            if (img && img.src.startsWith('data:')) {
              const match = img.src.match(/^data:([^;]+);base64,(.+)$/);
              if (match) {
                const mimeType = match[1];
                const base64Data = match[2];
                
                parts.push({
                  text: `\n[項目 ${index + 1}] (${statusText})\n時間：${timeString}\n類型：工作截圖（請直接分析下方附圖中的具體文字與對話內容，將其總結為工作細節，不要只寫"用戶貼了一張圖片"）\n`
                });
                parts.push({
                  inlineData: {
                    mimeType: mimeType,
                    data: base64Data
                  }
                });
              }
            }
          }
        });

        // 呼叫所選的 Gemini API 模型
        // v1beta 是 Gemini Developer API 的最新相容 REST 端點，能使用 AI Studio 的免費 API Key。
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModelName}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            contents: [{
              parts: parts
            }]
          })
        });

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.error?.message || `HTTP error! status: ${response.status}`);
        }

        const resData = await response.json();
        const reportText = resData.candidates?.[0]?.content?.parts?.[0]?.text;
        
        if (!reportText) {
          throw new Error('API 回傳了空內容，請稍後再試。');
        }

        // 顯示報告結果
        if (aiLoading) aiLoading.style.display = 'none';
        if (aiReportArea) {
          aiReportArea.style.display = 'block';
          aiReportArea.textContent = reportText;
        }
        if (btnCopyReport) btnCopyReport.style.display = 'block';
        if (btnDiscordPublish) btnDiscordPublish.style.display = 'block';

      } catch (err) {
        console.error('AI 報告生成失敗：', err);
        if (aiLoading) aiLoading.style.display = 'none';
        if (aiReportArea) {
          aiReportArea.style.display = 'block';
          
          let friendlyTip = '';
          const errMessageLower = err.message.toLowerCase();
          
          if (errMessageLower.includes('quota') || errMessageLower.includes('limit: 0') || errMessageLower.includes('exceeded')) {
            friendlyTip = `
<div style="background: rgba(253, 67, 25, 0.1); border: 1px solid var(--accent-color); padding: 12px 16px; border-radius: 8px; margin-bottom: 15px;">
  <span style="font-weight: bold; color: #FD4319;">⚠️ 額度已達上限 / 模型未啟用：</span><br>
  這代表您的 API Key 對於目前選擇的模型 <strong>${selectedModelName}</strong> <strong>沒有免費額度（額度限制為 0）</strong>或今日額度已用盡。<br>
  請稍後再試，或在左側「🤖 AI 報告設定」中切換為 <strong>Gemini 3.5 Flash（免費額度）</strong> 重新嘗試！
</div>`;
          } else if (errMessageLower.includes('high demand') || errMessageLower.includes('resource_exhausted') || errMessageLower.includes('rate limit') || errMessageLower.includes('429')) {
            friendlyTip = `
<div style="background: rgba(253, 67, 25, 0.1); border: 1px solid var(--accent-color); padding: 12px 16px; border-radius: 8px; margin-bottom: 15px;">
  <span style="font-weight: bold; color: #FD4319;">💡 智慧排解指南：</span><br>
  這代表您目前選擇的模型 <strong>${selectedModelName}</strong> 的 Google 免費伺服器正處於<strong>高負載或限流狀態</strong>。
  請稍後再試，或在左側「🤖 AI 報告設定」中切換為另一個免費模型 <strong>Gemini 3.5 Flash</strong> 重新嘗試！
</div>`;
          } else {
            friendlyTip = `
<div style="background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.1); padding: 12px 16px; border-radius: 8px; margin-bottom: 15px;">
  <span style="font-weight: bold; color: #fff;">💡 排解提示：</span><br>
  請檢查您的 API Key 是否填寫正確，或是嘗試切換至其他模型。
</div>`;
          }

          aiReportArea.innerHTML = `
            <span style="color: #ef4444; font-weight: 600; font-size: 1.1rem; display: block; margin-bottom: 10px;">❌ 報告生成失敗</span>
            ${friendlyTip}
            <strong>伺服器錯誤訊息：</strong><br>
            <code style="display: block; background: rgba(0,0,0,0.3); padding: 8px; border-radius: 6px; margin: 8px 0; font-family: monospace; color: #f43f5e; font-size: 0.85rem;">${err.message}</code>
          `;
        }
      }
    });
  }

  // === 10.5. 客製化黑曜石燈箱大圖檢視器 (Lightbox) 邏輯 ===
  const imageLightbox = document.getElementById('imageLightbox');
  const lightboxImg = document.getElementById('lightboxImg');
  const btnLightboxClose = document.getElementById('btnLightboxClose');

  function openLightbox(imageSrc) {
    if (imageLightbox && lightboxImg) {
      lightboxImg.src = imageSrc;
      imageLightbox.style.display = 'flex';
      document.body.style.overflow = 'hidden'; // 防止背景滾動
    }
  }

  function closeLightbox() {
    if (imageLightbox) {
      imageLightbox.style.display = 'none';
      document.body.style.overflow = '';
      if (lightboxImg) lightboxImg.src = ''; // 釋放記憶體
    }
  }

  if (btnLightboxClose) {
    btnLightboxClose.addEventListener('click', closeLightbox);
  }

  if (imageLightbox) {
    // 點選大圖或背景空白處，均能快速退出
    imageLightbox.addEventListener('click', (e) => {
      closeLightbox();
    });
  }

  // 鍵盤 ESC 鍵退出燈箱
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLightbox();
    }
  });

  // 鍵盤 ESC 鍵退出燈箱
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLightbox();
    }
  });

  // === 十一、即時天氣狀況模組 ===
  const WEATHER_LOCATIONS = {
    guting: { name: '桃園龜山', lat: 25.0180, lon: 121.3656 }
  };

  // 根據 WMO 天氣代碼與日夜狀態返回動態 SVG 圖示 (自帶 CSS 微動畫類別)
  function getWeatherIconSVG(code, isDay) {
    // 晴天 (0, 1)
    if (code === 0 || code === 1) {
      if (isDay) {
        // 太陽緩慢旋轉
        return `<svg class="weather-animate-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="4"></circle>
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>
        </svg>`;
      } else {
        // 月亮微幅漂浮
        return `<svg class="weather-animate-cloud" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
        </svg>`;
      }
    }

    // 多雲、陰天 (2, 3)
    if (code === 2 || code === 3) {
      return `<svg class="weather-animate-cloud" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M17 10A5 5 0 0 0 8 7.6a6 6 0 1 0 1.3 10.4H17a5 5 0 0 0 0-10z"></path>
      </svg>`;
    }

    // 霧 (45, 48)
    if (code === 45 || code === 48) {
      return `<svg class="weather-animate-cloud" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M17 10A5 5 0 0 0 8 7.6a6 6 0 1 0 1.3 10.4H17a5 5 0 0 0 0-10z"></path>
        <line x1="4" y1="20" x2="20" y2="20"></line>
      </svg>`;
    }

    // 雨天、陣雨 (51-67, 80-82)
    if (
      (code >= 51 && code <= 67) ||
      (code >= 80 && code <= 82)
    ) {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path class="weather-animate-cloud" d="M17 10A5 5 0 0 0 8 7.6a6 6 0 1 0 1.3 10.4H17a5 5 0 0 0 0-10z"></path>
        <line x1="9" y1="18" x2="9" y2="21" class="weather-animate-rain1"></line>
        <line x1="13" y1="18" x2="13" y2="21" class="weather-animate-rain2"></line>
        <line x1="17" y1="18" x2="17" y2="21" class="weather-animate-rain3"></line>
      </svg>`;
    }

    // 雷陣雨 (95, 96, 99)
    if (code === 95 || code === 96 || code === 99) {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path class="weather-animate-cloud" d="M17 10A5 5 0 0 0 8 7.6a6 6 0 1 0 1.3 10.4H17a5 5 0 0 0 0-10z"></path>
        <polygon class="weather-animate-lightning" points="13 10 9 17 12 17 11 23 16 15 13 15 13 10"></polygon>
      </svg>`;
    }

    // 預設降級圖示 (雲朵)
    return `<svg class="weather-animate-cloud" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17 10A5 5 0 0 0 8 7.6a6 6 0 1 0 1.3 10.4H17a5 5 0 0 0 0-10z"></path>
    </svg>`;
  }

  // WMO 天氣代碼對照繁體中文敘述
  function getWeatherDescription(code) {
    if (code === 0) return '晴朗無雲';
    if (code === 1) return '晴時多雲';
    if (code === 2) return '多雲';
    if (code === 3) return '陰天';
    if (code === 45 || code === 48) return '局部霧';
    if (code === 51 || code === 53 || code === 55) return '毛毛雨';
    if (code === 56 || code === 57) return '凍細雨';
    if (code === 61 || code === 63 || code === 65) return '陣雨';
    if (code === 66 || code === 67) return '局部凍雨';
    if (code === 71 || code === 73 || code === 75) return '局部降雪';
    if (code === 77) return '雪粒';
    if (code === 80 || code === 81 || code === 82) return '短暫陣雨';
    if (code === 85 || code === 86) return '短暫陣雪';
    if (code === 95 || code === 96 || code === 99) return '雷陣雨';
    return '陰晴不定';
  }

  // 初始化天氣模組 (支援點擊地名標籤一秒直接雙向切換)
  function initWeather() {
    const weatherLocationLabel = document.getElementById('weatherLocationLabel');
    const currentWeatherContainer = document.getElementById('currentWeatherContainer');
    const weatherIconWrapper = document.getElementById('weatherIconWrapper');
    const weatherTemp = document.getElementById('weatherTemp');
    const weatherDesc = document.getElementById('weatherDesc');

    if (!currentWeatherContainer) return;

    // 天氣地點固定為桃園龜山
    const savedLocation = 'guting';
    localStorage.removeItem('timeline_weather_location');

    // 異步獲取天氣數據，並快取 15 分鐘避免頻繁請求
    let lastFetchTime = 0;
    let cachedData = null;

    async function updateWeather() {
      const locationKey = savedLocation;
      const config = WEATHER_LOCATIONS[locationKey];
      if (!config) return;

      const now = Date.now();
      // 若有快取且未滿 15 分鐘，直接使用快取渲染，避免浪費資源
      if (cachedData && cachedData.key === locationKey && (now - lastFetchTime < 15 * 60 * 1000)) {
        renderWeather(cachedData.temp, cachedData.code, cachedData.isDay);
        return;
      }

      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${config.lat}&longitude=${config.lon}&current=temperature_2m,weather_code,is_day&timezone=Asia%2FTaipei`;
        const response = await fetch(url);
        if (!response.ok) throw new Error('天氣 API 請求失敗');

        const data = await response.json();
        const current = data.current;
        if (!current) throw new Error('無天氣數據');

        const temp = Math.round(current.temperature_2m);
        const code = current.weather_code;
        const isDay = current.is_day === 1;

        // 快取資料
        cachedData = { key: locationKey, temp, code, isDay };
        lastFetchTime = now;

        renderWeather(temp, code, isDay);
      } catch (err) {
        console.warn('天氣獲取失敗：', err);
        // 若在快取過期但請求失敗的情況下，若有舊快取則繼續使用，否則優雅隱藏天氣區塊
        if (cachedData && cachedData.key === locationKey) {
          renderWeather(cachedData.temp, cachedData.code, cachedData.isDay);
        } else {
          currentWeatherContainer.style.display = 'none';
        }
      }
    }

    function renderWeather(temp, code, isDay) {
      if (weatherLocationLabel) {
        weatherLocationLabel.textContent = WEATHER_LOCATIONS[savedLocation]?.name || '桃園龜山';
      }
      if (weatherTemp) weatherTemp.textContent = `${temp}°C`;
      if (weatherDesc) weatherDesc.textContent = getWeatherDescription(code);
      if (weatherIconWrapper) {
        weatherIconWrapper.innerHTML = getWeatherIconSVG(code, isDay);
      }
      currentWeatherContainer.style.display = 'flex';
    }

    // 立即更新一次天氣
    updateWeather();

    // 每 15 分鐘自動背景更新
    setInterval(updateWeather, 15 * 60 * 1000);
  }

  function clearSignedOutTimeline() {
    if (unsubscribeTasks) {
      unsubscribeTasks();
      unsubscribeTasks = null;
    }
    loadedTaskIds = new Set();
    isLoadingFromStorage = true;
    imagesContainer.innerHTML = '';
    isLoadingFromStorage = false;
    updateTaskProgress();
    refreshTaskManager();
  }

  function startGuestMode() {
    if (unsubscribeTasks) {
      unsubscribeTasks();
      unsubscribeTasks = null;
    }
    currentUser = null;
    isGuestMode = true;
    guestSchedules.clear();
    loadedTaskIds = new Set();
    selectedDate = normalizeDate(new Date().toISOString().slice(0, 10));
    document.body.classList.remove('signed-out');
    authUserControls.hidden = false;
    authUserName.textContent = '訪客模式';
    guestDataNotice.hidden = false;
    renderTasks(selectedDate);
  }

  function endGuestMode() {
    isGuestMode = false;
    guestSchedules.clear();
    loadedTaskIds = new Set();
    guestDataNotice.hidden = true;
    authUserControls.hidden = true;
    document.body.classList.add('signed-out');
    clearSignedOutTimeline();
  }

  btnGuestStart.addEventListener('click', startGuestMode);
  btnLogout.addEventListener('click', () => {
    if (isGuestMode) {
      endGuestMode();
      return;
    }
    if (auth) signOut(auth);
  });

  if (!hasFirebaseConfig) {
    document.body.classList.add('signed-out');
    authMessage.textContent = '請先在 firebase-config.js 填入 Firebase 網頁設定值。';
    btnGoogleLogin.addEventListener('click', () => {
      authMessage.textContent = '尚未設定 Firebase。請填入 firebase-config.js 的 apiKey、authDomain、projectId 與 appId 後重新整理頁面。';
    });

  } else {
    btnGoogleLogin.addEventListener('click', async () => {
      try {
        if (isGuestMode) endGuestMode();
        await signInWithPopup(auth, new GoogleAuthProvider());
      } catch (error) {
        authMessage.textContent = `登入失敗：${error.message}`;
      }
    });
    onAuthStateChanged(auth, (user) => {
      if (isGuestMode) return;
      currentUser = user;
      document.body.classList.toggle('signed-out', !user);
      authUserControls.hidden = !user;
      if (!user) {
        clearSignedOutTimeline();
        return;
      }
      authUserName.textContent = user.displayName || user.email || '已登入';
      renderTasks(selectedDate);
    });
  }

  // 初始化天氣模組
  initWeather();

  // 立即執行一次即時時間更新，並啟動定時器
  updateTime();
  setInterval(updateTime, 1000);
});
