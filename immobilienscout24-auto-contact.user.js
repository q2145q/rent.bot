// ==UserScript==
// @name         ImmobilienScout24 Auto Contact Form (History + Telegram + AutoClose)
// @namespace    http://tampermonkey.net/
// @version      8.0
// @description  Автозаполнение и автоотправка контактной формы на IS24 + история + Telegram + закрытие вкладки после подтверждения
// @author       You
// @match        https://www.immobilienscout24.de/expose/*
// @grant        GM_xmlhttpRequest
// @connect      api.telegram.org
// ==/UserScript==

(function () {
  'use strict';

  // =========================
  // ⚙️ НАСТРОЙКИ
  // =========================
  const CONFIG = {
    autoStart: true,           // Автоматически запускать при загрузке страницы
    autoSubmit: true,          // Автоматически отправлять форму
    submitDelay: 2000,         // Задержка перед отправкой (мс)
    startDelay: 3000,          // Задержка перед началом автозаполнения (мс)
    maxAttempts: 5,            // Максимум попыток дождаться формы

    // Telegram
    telegramEnabled: true,
    telegramToken: '6011501894:AAHB03WbHmbPOjuCcsKdLWqC2L1eRa5pQwQ',
    telegramChatId: -5127049956,

    // История
    historyStorageKey: 'is24_autocontact_sent_history_v5',

    // Ожидание подтверждения "Nachricht gesendet"
    successWaitMs: 20000,

    // Закрытие вкладки после успеха
    closeTabAfterSuccess: true,
    closeTabDelayMs: 1500
  };

  // =========================
  // Данные для заполнения
  // =========================
  const formData = {
    message: `Ehepaar (deutsche Spätaussiedler) sucht 2-Zi.-Wohnung bis 65 qm in Berlin. Jobcenter übernimmt Miete. WBS 100 vorhanden. Wir sind Wissenschaftlerin und Logistiker von Beruf, Nichtraucher, ruhiger Alltag, an guter Nachbarschaft interessiert, engagiert in der Hausgemeinschaft.`,
    salutation: 'FEMALE',
    firstName: 'Elena',
    lastName: 'Kulagina',
    email: 'elkulagina600@gmail.com',
    phoneNumber: '+49 157 35811963',
    moveInDateType: 'FROM_NOW',
    numberOfPersons: 'TWO_PERSON',
    hasPets: 'FALSE',
    employmentRelationship: 'UNEMPLOYED',
    income: 'OVER_1000_UPTO_1500',
    applicationPackageCompleted: 'TRUE'
  };

  let attemptCount = 0;
  let isProcessing = false;

  // =========================
  // История: никогда не отправлять дважды
  // =========================
  function getExposeIdFromUrl(url = location.href) {
    const m = url.match(/\/expose\/(\d+)/i);
    return m ? m[1] : null;
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(CONFIG.historyStorageKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      console.warn('History parse error:', e);
      return {};
    }
  }

  function saveHistory(historyObj) {
    try {
      localStorage.setItem(CONFIG.historyStorageKey, JSON.stringify(historyObj));
      return true;
    } catch (e) {
      console.warn('History save error:', e);
      return false;
    }
  }

  function isAlreadySent(exposeId) {
    if (!exposeId) return false;
    const h = loadHistory();
    return Boolean(h[exposeId] && h[exposeId].sentAt);
  }

  function markAsSent(exposeId, payload = {}) {
    if (!exposeId) return false;
    const h = loadHistory();
    const prev = h[exposeId] || {};
    h[exposeId] = {
      ...prev,
      sentAt: prev.sentAt || new Date().toISOString(),
      url: prev.url || location.href,
      ...payload
    };
    return saveHistory(h);
  }

  function resetHistory() {
    localStorage.removeItem(CONFIG.historyStorageKey);
    console.log('🧹 История очищена');
  }

  // =========================
  // Telegram (обходит CORS через GM_xmlhttpRequest)
  // =========================
  function sendTelegramNotification(text) {
    return new Promise((resolve) => {
      if (!CONFIG.telegramEnabled) return resolve(false);
      if (!CONFIG.telegramToken || !CONFIG.telegramChatId) return resolve(false);

      GM_xmlhttpRequest({
        method: 'POST',
        url: `https://api.telegram.org/bot${CONFIG.telegramToken}/sendMessage`,
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify({
          chat_id: CONFIG.telegramChatId,
          text
        }),
        onload: (resp) => {
          console.log('📨 Telegram response:', resp.status, resp.responseText);
          resolve(resp.status >= 200 && resp.status < 300);
        },
        onerror: (err) => {
          console.warn('Telegram send error:', err);
          resolve(false);
        }
      });
    });
  }

  function buildTelegramText(exposeUrl) {
    return `Я отправил анкету вот по такому объявлению (${exposeUrl})`;
  }

  async function sendTelegramOncePerExpose(exposeId, text) {
    const hist = loadHistory();
    const entry = hist[exposeId] || null;

    if (entry && entry.telegramNotified) {
      console.log('📨 Telegram: уже уведомляли по этому объявлению');
      return true;
    }

    const ok = await sendTelegramNotification(text);

    if (ok) {
      const h = loadHistory();
      const prev = h[exposeId] || {};
      h[exposeId] = {
        ...prev,
        url: prev.url || location.href,
        telegramNotified: true,
        telegramNotifiedAt: new Date().toISOString()
      };
      saveHistory(h);
    }

    return ok;
  }

  // =========================
  // Ввод текста (реалистичный/React-friendly)
  // =========================
  function simulateTyping(element, text) {
    element.focus();
    element.click();
    element.value = '';

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      element.value += char;

      const inputEvent = new InputEvent('input', {
        data: char,
        inputType: 'insertText',
        bubbles: true,
        cancelable: true
      });

      element.dispatchEvent(inputEvent);
    }

    element.dispatchEvent(new Event('change', { bubbles: true }));
    element.blur();
  }

  function setReactValue(element, value) {
    const lastValue = element.value;
    element.value = value;
    const event = new Event('input', { bubbles: true });
    const tracker = element._valueTracker;
    if (tracker) tracker.setValue(lastValue);
    element.dispatchEvent(event);
  }

  // Заполнение сообщения (несколько вариантов селекторов)
  function fillMessageField() {
    const textarea =
      document.querySelector('textarea#message') ||
      document.querySelector('textarea[name="message"]') ||
      document.querySelector('textarea[data-testid="message"]') ||
      document.querySelector('textarea');

    if (textarea) {
      console.log('📝 Заполняю сообщение...');

      try {
        setReactValue(textarea, formData.message);
      } catch (e) {
        simulateTyping(textarea, formData.message);
      }

      return true;
    }
    return false;
  }

  function fillTextField(selector, value) {
    const element = document.querySelector(selector);
    if (element && !element.disabled) {
      element.focus();
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  }

  function selectOption(selector, value) {
    const element = document.querySelector(selector);
    if (element) {
      element.value = value;
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  }

  function setCheckbox(selector, checked) {
    const element = document.querySelector(selector);
    if (element) {
      element.checked = checked;
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  }

  // =========================
  // Кнопка submit "Abschicken" (как вы показали)
  // =========================
  function findAbschickenSubmitButton() {
    const candidates = Array.from(document.querySelectorAll('button[type="submit"]'));

    // 1) приоритет: type=submit + текст Abschicken + primary-class (как в DOM)
    const byPrimary = candidates.find(btn =>
      (btn.textContent || '').trim() === 'Abschicken' &&
      /Button_button-primary__/.test(btn.className || '')
    );
    if (byPrimary) return byPrimary;

    // 2) fallback: type=submit + текст Abschicken
    const byText = candidates.find(btn => (btn.textContent || '').trim() === 'Abschicken');
    if (byText) return byText;

    // 3) fallback: любая кнопка с текстом Abschicken
    const any = Array.from(document.querySelectorAll('button'))
      .find(btn => (btn.textContent || '').trim() === 'Abschicken');
    if (any) return any;

    return null;
  }

  // =========================
  // Успех: плашка "Nachricht gesendet" (без редиректа)
  // =========================
  function waitForConfirmSuccess(timeoutMs = CONFIG.successWaitMs) {
    return new Promise((resolve) => {
      let done = false;

      const isSuccessNow = () => {
        const root = document.body || document.documentElement;
        if (!root) return false;

        const text = (root.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (!text) return false;

        // Точно как на вашем скрине + запас
        const markers = [
          'nachricht gesendet',
          'deine nachricht ist auf dem weg',
          'deine nachricht ist auf dem weg zu',
          'wir haben deine nachricht erhalten',
          'vielen dank'
        ];

        return markers.some(m => text.includes(m));
      };

      // мгновенная проверка
      if (isSuccessNow()) return resolve(true);

      const observer = new MutationObserver(() => {
        if (done) return;
        if (isSuccessNow()) {
          done = true;
          observer.disconnect();
          resolve(true);
        }
      });

      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true
      });

      setTimeout(() => {
        if (done) return;
        observer.disconnect();
        resolve(false);
      }, timeoutMs);
    });
  }

  // =========================
  // Отправка: нажать Abschicken -> дождаться плашки -> TG -> закрыть
  // =========================
  async function submitFormAndPostActions(exposeId) {
    console.log('📤 Отправляю форму (Abschicken)...');

    const submitButton = findAbschickenSubmitButton();

    if (!submitButton) {
      console.log('❌ Кнопка Abschicken (submit) не найдена');
      return false;
    }
    if (submitButton.disabled) {
      console.log('❌ Кнопка Abschicken найдена, но disabled');
      return false;
    }

    submitButton.click();
    console.log('✅ Нажал Abschicken. Жду подтверждение...');

    const success = await waitForConfirmSuccess(CONFIG.successWaitMs);

    if (!success) {
      console.log('⚠️ Подтверждение не найдено. TG не отправляю и не закрываю вкладку.');
      return false;
    }

    console.log('✅ Подтверждение отправки найдено (Nachricht gesendet)');

    // 1) История
    markAsSent(exposeId, { status: 'success_confirmed' });

    // 2) Telegram
    const tgText = buildTelegramText(location.href);
    await sendTelegramOncePerExpose(exposeId, tgText);

    // 3) Закрыть вкладку
    if (CONFIG.closeTabAfterSuccess) {
      setTimeout(() => {
        console.log('🧹 Пытаюсь закрыть вкладку...');
        window.close();
      }, CONFIG.closeTabDelayMs);
    }

    return true;
  }

  // =========================
  // Основная функция автозаполнения
  // =========================
  function autoFillForm(autoSubmitAfter = false) {
    if (isProcessing) {
      console.log('⚠️ Уже в процессе заполнения...');
      return;
    }

    isProcessing = true;
    attemptCount++;

    console.log(`🚀 Попытка заполнения #${attemptCount}...`);

    const success = fillMessageField();

    if (!success && attemptCount < CONFIG.maxAttempts) {
      console.log('⚠️ Форма не готова, повторяю через 2 секунды...');
      isProcessing = false;
      setTimeout(() => autoFillForm(autoSubmitAfter), 2000);
      return;
    }

    setTimeout(() => {
      // Эти поля могут отличаться — оставил как у вас
      selectOption('select[name="salutation"]', formData.salutation);
      fillTextField('input[name="firstName"]', formData.firstName);
      fillTextField('input[name="lastName"]', formData.lastName);
      fillTextField('input[name="phoneNumber"]', formData.phoneNumber);
      fillTextField('input[name="email"]', formData.email);

      selectOption('select[name="moveInDateType"]', formData.moveInDateType);
      selectOption('select[name="numberOfPersons"]', formData.numberOfPersons);
      selectOption('select[name="hasPets"]', formData.hasPets);
      selectOption('select[name="employmentRelationship"]', formData.employmentRelationship);
      selectOption('select[name="income"]', formData.income);
      selectOption('select[name="applicationPackageCompleted"]', formData.applicationPackageCompleted);

      setCheckbox('#sendUserProfile', true);
      setCheckbox('#followAnAgent', true);
      setCheckbox('#isRelocationOfferChecked', false);

      console.log('✨ Заполнение завершено!');

      if (autoSubmitAfter && CONFIG.autoSubmit) {
        console.log(`⏰ Отправка через ${CONFIG.submitDelay / 1000} секунд...`);
        const exposeId = getExposeIdFromUrl();

        setTimeout(async () => {
          try {
            await submitFormAndPostActions(exposeId);
          } finally {
            isProcessing = false;
          }
        }, CONFIG.submitDelay);
      } else {
        isProcessing = false;
      }
    }, 1000);
  }

  // =========================
  // Автоматический запуск
  // =========================
  function autoStart() {
    const exposeId = getExposeIdFromUrl();

    if (!exposeId) {
      console.log('❌ Не удалось определить exposeId из URL, отмена');
      return;
    }

    // Правило №1: не отправлять повторно
    if (isAlreadySent(exposeId)) {
      const info = loadHistory()[exposeId];
      console.log('🛑 Уже отправляли по этому объявлению. Пропускаю.', info);
      return;
    }

    console.log('🤖 Автоматический запуск через ' + (CONFIG.startDelay / 1000) + ' секунд...');

    setTimeout(() => {
      // Ищем кнопку "Nachricht" для открытия формы
      const nachrichtBtn =
        Array.from(document.querySelectorAll('button')).find(btn =>
          (btn.textContent || '').includes('Nachricht')
        ) ||
        document.querySelector('[data-qa="sendButton"]') ||
        document.querySelector('[data-testid="contact-button"]');

      if (nachrichtBtn) {
        console.log('🔍 Открываю форму...');
        nachrichtBtn.click();

        setTimeout(() => {
          autoFillForm(true); // автоотправка после заполнения
        }, 2000);
      } else {
        console.log('⚠️ Кнопка контакта не найдена');
        setTimeout(autoStart, 5000);
      }
    }, CONFIG.startDelay);
  }

  // =========================
  // Кнопки управления (как у вас, оставил)
  // =========================
  function addControlButton() {
    const button = document.createElement('button');
    button.id = 'auto-fill-control';
    button.textContent = CONFIG.autoStart ? '⏸️ Остановить' : '▶️ Запустить';
    button.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      z-index: 99999;
      background: ${CONFIG.autoStart ? '#FF6B6B' : '#00D99B'};
      color: white;
      border: none;
      padding: 12px 20px;
      border-radius: 8px;
      font-size: 16px;
      font-weight: bold;
      cursor: pointer;
      box-shadow: 0 4px 6px rgba(0,0,0,0.2);
    `;

    button.onclick = () => {
      if (CONFIG.autoStart) {
        CONFIG.autoStart = false;
        button.textContent = '▶️ Запустить';
        button.style.background = '#00D99B';
        console.log('⏹️ Автозаполнение остановлено');
      } else {
        CONFIG.autoStart = true;
        autoStart();
        button.textContent = '⏸️ Остановить';
        button.style.background = '#FF6B6B';
      }
    };

    document.body.appendChild(button);
  }

  function addResetHistoryButton() {
    const resetBtn = document.createElement('button');
    resetBtn.id = 'auto-fill-reset-history';
    resetBtn.textContent = '🧹 Сбросить историю';
    resetBtn.style.cssText = `
      position: fixed;
      bottom: 70px;
      right: 20px;
      z-index: 99999;
      background: #444;
      color: white;
      border: none;
      padding: 10px 14px;
      border-radius: 8px;
      font-size: 13px;
      cursor: pointer;
      box-shadow: 0 4px 6px rgba(0,0,0,0.2);
    `;
    resetBtn.onclick = () => resetHistory();
    document.body.appendChild(resetBtn);
  }

  function addTelegramTestButton() {
    const testBtn = document.createElement('button');
    testBtn.id = 'auto-fill-test-telegram';
    testBtn.textContent = '📨 Test TG';
    testBtn.style.cssText = `
      position: fixed;
      bottom: 110px;
      right: 20px;
      z-index: 99999;
      background: #2a7;
      color: white;
      border: none;
      padding: 10px 14px;
      border-radius: 8px;
      font-size: 13px;
      cursor: pointer;
      box-shadow: 0 4px 6px rgba(0,0,0,0.2);
    `;
    testBtn.onclick = async () => {
      const ok = await sendTelegramNotification('Test message from Tampermonkey');
      console.log('TG test result:', ok);
    };
    document.body.appendChild(testBtn);
  }

  // =========================
  // ЗАПУСК
  // =========================
  console.log('💚 ImmobilienScout24 автозаполнение загружено (History + Telegram + AutoClose)');

  setTimeout(addControlButton, 1000);
  setTimeout(addResetHistoryButton, 1200);
  setTimeout(addTelegramTestButton, 1400);

  if (CONFIG.autoStart) {
    autoStart();
  }

})();