// ==UserScript==
// @name         ImmoScout24 Auto Opener v2
// @namespace    http://immoscout.auto.opener/
// @version      2.1
// @description  Обновляет страницу каждые 5 минут и автоматически открывает непросмотренные объявления
// @author       You
// @match        https://www.immobilienscout24.de/Suche/de/*/wohnung-mieten*
// @match        https://www.immobilienscout24.de/Suche/de/*/*/wohnung-mieten*
// @match        https://www.immobilienscout24.de/Suche/de/*/*/*/wohnung-mieten*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_openInTab
// ==/UserScript==

(function() {
    'use strict';

    // Ключ для хранения открытых объявлений
    const STORAGE_KEY = 'openedListings';
    const REFRESH_INTERVAL = 5 * 60 * 1000; // 5 минут в миллисекундах
    const AUTO_OPEN_KEY = 'autoOpenEnabled';
    const MAX_TABS_PER_CHECK = 3; // Максимум вкладок за одну проверку

    // Получаем сохраненные открытые объявления
    function getOpenedListings() {
        const stored = GM_getValue(STORAGE_KEY, '[]');
        try {
            return JSON.parse(stored);
        } catch {
            return [];
        }
    }

    // Сохраняем открытые объявления
    function saveOpenedListings(listings) {
        GM_setValue(STORAGE_KEY, JSON.stringify(listings));
    }

    // Получаем настройку автооткрытия
    function isAutoOpenEnabled() {
        return GM_getValue(AUTO_OPEN_KEY, true);
    }

    // Сохраняем настройку автооткрытия
    function setAutoOpenEnabled(enabled) {
        GM_setValue(AUTO_OPEN_KEY, enabled);
    }

    // Функция для извлечения ID объявления из элемента
    function getListingId(element) {
        const obid = element.getAttribute('data-obid');
        if (obid) return obid;

        const link = element.querySelector('a[href*="/expose/"]');
        if (link) {
            const match = link.href.match(/\/expose\/(\d+)/);
            if (match) return match[1];
        }

        return null;
    }

    // Функция для автоматического открытия объявлений
    function autoOpenNewListings() {
        console.log('Автоматическая проверка непросмотренных объявлений...');

        const openedListings = getOpenedListings();
        const newListingsToOpen = [];

        // Ищем ВСЕ карточки объявлений
        const allListings = document.querySelectorAll('.listing-card[data-obid]');

        allListings.forEach(listing => {
            const listingId = getListingId(listing);

            if (listingId && !openedListings.includes(listingId)) {
                const link = listing.querySelector('a[href*="/expose/"]');

                if (link && link.href.includes('/expose/')) {
                    newListingsToOpen.push({
                        id: listingId,
                        url: link.href,
                        title: listing.querySelector('h2')?.textContent || 'Без названия'
                    });
                }
            }
        });

        if (newListingsToOpen.length > 0 && isAutoOpenEnabled()) {
            console.log(`Найдено ${newListingsToOpen.length} непросмотренных объявлений. Открываю автоматически...`);
            showNotification(`Открываю ${newListingsToOpen.length} новых объявлений...`, 'success');

            // Используем GM_openInTab для обхода блокировки попапов
            newListingsToOpen.forEach((listing, index) => {
                setTimeout(() => {
                    try {
                        // GM_openInTab работает без пользовательского взаимодействия
                        GM_openInTab(listing.url, {
                            active: false, // Открываем в фоне
                            insert: true,  // Вставляем рядом с текущей вкладкой
                            setParent: true // Группируем вкладки
                        });

                        // Добавляем в список открытых
                        const currentOpened = getOpenedListings();
                        currentOpened.push(listing.id);
                        saveOpenedListings(currentOpened);

                        console.log(`✅ Открыто: ${listing.title} (ID: ${listing.id})`);
                    } catch (error) {
                        console.error(`❌ Ошибка при открытии: ${listing.title}`, error);
                    }
                }, index * 2000); // Задержка 2 секунды между открытиями
            });
        } else if (newListingsToOpen.length > 0) {
            console.log(`Найдено ${newListingsToOpen.length} новых объявлений, но автооткрытие отключено`);
            showNotification(`${newListingsToOpen.length} новых объявлений (автооткрытие отключено)`, 'info');
        } else {
            console.log('Новых объявлений не найдено');
            showNotification('Новых объявлений не найдено', 'info');
        }

        updateStats(openedListings.length, allListings.length);
    }

    // Функция для показа уведомлений
    function showNotification(message, type = 'info') {
        const colors = {
            success: '#4CAF50',
            info: '#2196F3',
            warning: '#FF9800',
            error: '#f44336'
        };

        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            bottom: 20px;
            right: 20px;
            background: ${colors[type]};
            color: white;
            padding: 15px 20px;
            border-radius: 5px;
            font-family: Arial, sans-serif;
            font-size: 14px;
            z-index: 10001;
            animation: slideIn 0.3s ease-in;
            box-shadow: 0 2px 5px rgba(0,0,0,0.2);
        `;
        notification.textContent = message;
        document.body.appendChild(notification);

        setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease-out';
            setTimeout(() => notification.remove(), 300);
        }, 5000);
    }

    // Функция для отображения статистики
    function updateStats(opened, total) {
        let statsDiv = document.getElementById('listing-stats');
        if (!statsDiv) {
            statsDiv = document.createElement('div');
            statsDiv.id = 'listing-stats';
            statsDiv.style.cssText = `
                position: fixed;
                top: 110px;
                right: 10px;
                background: rgba(0, 0, 0, 0.7);
                color: white;
                padding: 8px 12px;
                border-radius: 5px;
                font-family: Arial, sans-serif;
                font-size: 12px;
                z-index: 9999;
            `;
            document.body.appendChild(statsDiv);
        }
        statsDiv.innerHTML = `📊 Просмотрено: <strong>${opened}</strong> из <strong>${total}</strong><br>
                              ⚙️ Макс. за раз: <strong>${MAX_TABS_PER_CHECK}</strong>`;
    }

    // Функция для создания панели управления
    function createControlPanel() {
        const controlPanel = document.createElement('div');
        controlPanel.id = 'auto-refresh-control';
        controlPanel.style.cssText = `
            position: fixed;
            top: 10px;
            right: 10px;
            background: rgba(0, 0, 0, 0.85);
            color: white;
            padding: 15px;
            border-radius: 8px;
            font-family: Arial, sans-serif;
            font-size: 14px;
            z-index: 10000;
            min-width: 250px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.3);
        `;

        // Таймер
        const timerDiv = document.createElement('div');
        timerDiv.id = 'timer-display';
        timerDiv.style.cssText = `
            font-size: 16px;
            font-weight: bold;
            margin-bottom: 10px;
            text-align: center;
        `;

        // Переключатель автооткрытия
        const autoOpenToggle = document.createElement('label');
        autoOpenToggle.style.cssText = `
            display: flex;
            align-items: center;
            margin-bottom: 10px;
            cursor: pointer;
        `;

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = isAutoOpenEnabled();
        checkbox.style.cssText = `margin-right: 8px;`;
        checkbox.onchange = (e) => {
            setAutoOpenEnabled(e.target.checked);
            showNotification(
                e.target.checked ? 'Автооткрытие включено' : 'Автооткрытие отключено',
                'info'
            );
        };

        autoOpenToggle.appendChild(checkbox);
        autoOpenToggle.appendChild(document.createTextNode('🚀 Автооткрытие вкладок'));

        // Кнопки управления
        const buttonContainer = document.createElement('div');
        buttonContainer.style.cssText = `
            display: flex;
            gap: 5px;
            margin-top: 10px;
        `;

        // Кнопка проверки сейчас
        const checkNowButton = document.createElement('button');
        checkNowButton.textContent = '🔍 Проверить';
        checkNowButton.title = 'Проверить и открыть новые объявления сейчас';
        checkNowButton.style.cssText = `
            flex: 1;
            padding: 6px 10px;
            background: #2196F3;
            color: white;
            border: none;
            border-radius: 4px;
            cursor: pointer;
            font-size: 12px;
        `;
        checkNowButton.onclick = () => {
            autoOpenNewListings();
        };

        // Кнопка обновления
        const refreshButton = document.createElement('button');
        refreshButton.textContent = '🔄';
        refreshButton.title = 'Обновить страницу';
        refreshButton.style.cssText = `
            padding: 6px 10px;
            background: #4CAF50;
            color: white;
            border: none;
            border-radius: 4px;
            cursor: pointer;
            font-size: 12px;
        `;
        refreshButton.onclick = () => {
            location.reload();
        };

        // Кнопка сброса
        const resetButton = document.createElement('button');
        resetButton.textContent = '🗑️';
        resetButton.title = 'Очистить историю';
        resetButton.style.cssText = `
            padding: 6px 10px;
            background: #f44336;
            color: white;
            border: none;
            border-radius: 4px;
            cursor: pointer;
            font-size: 12px;
        `;
        resetButton.onclick = () => {
            if (confirm('Удалить историю просмотренных объявлений?')) {
                saveOpenedListings([]);
                showNotification('История очищена!', 'success');
                setTimeout(() => location.reload(), 1000);
            }
        };

        buttonContainer.appendChild(checkNowButton);
        buttonContainer.appendChild(refreshButton);
        buttonContainer.appendChild(resetButton);

        controlPanel.appendChild(timerDiv);
        controlPanel.appendChild(autoOpenToggle);
        controlPanel.appendChild(buttonContainer);
        document.body.appendChild(controlPanel);

        // Запускаем таймер
        let timeLeft = REFRESH_INTERVAL;
        const updateTimer = setInterval(() => {
            timeLeft -= 1000;
            const minutes = Math.floor(timeLeft / 60000);
            const seconds = Math.floor((timeLeft % 60000) / 1000);

            timerDiv.innerHTML = `⏱️ ${minutes}:${seconds.toString().padStart(2, '0')}`;

            if (timeLeft <= 0) {
                clearInterval(updateTimer);
                location.reload();
            }
        }, 1000);
    }

    // Добавляем стили для анимации
    function addStyles() {
        const style = document.createElement('style');
        style.textContent = `
            @keyframes slideIn {
                from {
                    transform: translateX(100%);
                    opacity: 0;
                }
                to {
                    transform: translateX(0);
                    opacity: 1;
                }
            }
            @keyframes slideOut {
                from {
                    transform: translateX(0);
                    opacity: 1;
                }
                to {
                    transform: translateX(100%);
                    opacity: 0;
                }
            }
            #auto-refresh-control button:hover {
                opacity: 0.8;
            }
        `;
        document.head.appendChild(style);
    }

    // Инициализация скрипта
    function init() {
        console.log('🏠 ImmobilienScout24 Auto-Refresh v2.0 запущен');

        addStyles();
        createControlPanel();

        // Ждем загрузки и сразу проверяем
        setTimeout(() => {
            autoOpenNewListings();
        }, 3000);
    }

    // Запускаем скрипт
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();