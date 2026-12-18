(function () {
  'use strict';
  var app = window.MM;
  var host = document.getElementById('vendorCalendar');
  if (!host) return;
  var editing = host.hasAttribute('data-editable');
  var english = app.i18n.lang === 'en';
  var escape = app.dom.esc;
  var schedule = app.schedule;
  var store = app.data.storeById[editing ? app.owner.stallId() : app.url.param('s')] || app.data.stores[0];
  var key = 'marketmesh.closures.v1.' + store.id;
  var today = schedule.today();
  var month = today.slice(0, 7);
  var readFailed = false;
  var weekdays = english ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['일', '월', '화', '수', '목', '금', '토'];
  function read() {
    try {
      var value = JSON.parse(localStorage.getItem(key) || '{}');
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid schedule');
      readFailed = false;
      return { dates: schedule.clean(value.dates), updatedAt: Number.isFinite(value.updatedAt) && value.updatedAt > 0 ? value.updatedAt : null };
    } catch (error) { readFailed = true; return { dates: [], updatedAt: null }; }
  }
  var data = read();
  host.innerHTML = '<div class="calendar-heading"><div><h2>' + (english ? 'Monthly shop calendar' : '월별 점포 일정') + '</h2>' +
    '<p>' + escape(app.pick(store)) + '</p></div>' + (editing ? '<a class="btn" href="' + app.url.store(store.id) + '#vendorCalendar">' + (english ? 'Customer view' : '손님 화면') + '</a>' : '') + '</div>' +
    '<p class="calendar-help">' + (editing ? (english ? 'Select a date to mark a rest day. Select it again to remove it. Changes save automatically.' : '쉬는 날짜를 누르면 바로 저장됩니다. 다시 누르면 휴무가 해제됩니다.') : (english ? 'Red dates are rest days entered by the vendor.' : '빨간 날짜는 상인이 등록한 휴무일입니다.')) + '</p>' +
    '<div class="calendar-controls"><button type="button" class="btn" data-month-step="-1" aria-label="' + (english ? 'Previous month' : '이전 달') + '">‹</button><h3 id="calendarMonth" aria-live="polite"></h3><button type="button" class="btn" data-month-step="1" aria-label="' + (english ? 'Next month' : '다음 달') + '">›</button><button type="button" class="btn" id="calendarToday">' + (english ? 'This month' : '이번 달') + '</button></div>' +
    '<div class="calendar-legend"><span class="calendar-legend__closed">' + (english ? 'Vendor rest day' : '점포 휴무') + '</span><span class="calendar-legend__holiday">' + (english ? 'Public holiday · label only' : '공휴일 · 이름만 표시') + '</span></div>' +
    '<div id="calendarGrid"></div><p id="calendarCoverage" class="calendar-note"></p>' +
    (editing ? '<form id="restDayForm" class="calendar-entry"><label for="restDate">' + (english ? 'Enter a rest date' : '휴무 날짜 입력') + '</label><input id="restDate" type="date" min="1900-01-01" max="2100-12-31" required><button type="submit" class="btn btn--primary">' + (english ? 'Add rest day' : '휴무일 추가') + '</button></form>' : '') +
    '<p id="calendarStatus" role="status" aria-live="polite"></p><p id="calendarUpdated" class="calendar-note"></p>' +
    '<p class="calendar-note">' + (english ? 'Holidays never change shop status. Unmarked dates have no closure entered; they are not a guarantee of opening. This prototype saves schedules in this browser only.' : '공휴일은 점포 휴무를 자동으로 설정하지 않습니다. 표시 없는 날은 휴무 미등록이며 영업을 보장하지 않습니다. 이 시연의 일정은 현재 브라우저에만 저장됩니다.') + '</p>' +
    '<a class="calendar-source" href="docs/holiday-sources.html">' + (english ? 'Holiday sources & coverage' : '공휴일 출처·제공 범위') + '</a>';
  function element(id) { return host.querySelector('#' + id); }
  function paint() {
    var year = Number(month.slice(0, 4));
    var monthIndex = Number(month.slice(5)) - 1;
    var days = schedule.monthDays(year, monthIndex);
    var first = new Date(days[0] + 'T00:00:00Z').getUTCDay();
    var title = new Intl.DateTimeFormat(english ? 'en' : 'ko', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(days[0] + 'T00:00:00Z'));
    element('calendarMonth').textContent = title;
    var cells = Array.from({ length: first }, function () { return '<td class="calendar-blank"></td>'; });
    days.forEach(function (date) {
      var state = schedule.status(date, data.dates);
      var holiday = state.holiday ? app.pick(state.holiday) : '';
      var label = date + (state.closed ? (english ? ' · Closed' : ' · 휴무') : (english ? ' · No closure entered' : ' · 휴무 미등록')) + (holiday ? ' · ' + holiday : '');
      var inside = '<time datetime="' + date + '">' + Number(date.slice(8)) + '</time>' +
        (state.closed ? '<span class="calendar-rest">' + (english ? 'Closed' : '휴무') + '</span>' : '') +
        (holiday ? '<span class="calendar-holiday">' + escape(holiday) + '</span>' : '');
      cells.push('<td class="' + (state.closed ? 'calendar-closed' : '') + '">' +
        (editing ? '<button type="button" class="calendar-day" data-rest-date="' + date + '" aria-pressed="' + state.closed + '" aria-label="' + escape(label) + '"' : '<div class="calendar-day" role="group" aria-label="' + escape(label) + '"') +
        (date === today ? ' aria-current="date"' : '') + '>' + inside + (editing ? '</button>' : '</div>') + '</td>');
    });
    while (cells.length % 7) cells.push('<td class="calendar-blank"></td>');
    var rows = [];
    for (var index = 0; index < cells.length; index += 7) rows.push('<tr>' + cells.slice(index, index + 7).join('') + '</tr>');
    element('calendarGrid').innerHTML = '<table class="calendar-table"><caption class="sr-only">' + escape(app.pick(store) + ' · ' + title) + '</caption><thead><tr>' + weekdays.map(function (day) { return '<th scope="col">' + day + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>';
    element('calendarUpdated').textContent = readFailed ? (english ? 'Schedule unavailable. Browser storage could not be read.' : '일정을 불러오지 못했습니다. 브라우저 저장소를 확인해주세요.') : data.updatedAt ? (english ? 'Schedule updated: ' : '일정 수정: ') + app.fmt.stamp(new Date(data.updatedAt)) : (english ? 'The vendor has not entered a schedule yet.' : '상인이 아직 일정을 등록하지 않았습니다.');
    element('calendarCoverage').textContent = app.holidays.years.indexOf(year) < 0 ? (english ? 'Holiday labels are unavailable for this year. Vendor rest dates still work.' : '이 연도의 공휴일 정보는 제공되지 않습니다. 상인 휴무일은 계속 등록할 수 있습니다.') : '';
    host.querySelector('[data-month-step="-1"]').disabled = month === '1900-01';
    host.querySelector('[data-month-step="1"]').disabled = month === '2100-12';
  }
  function persist(date, addOnly) {
    if (!schedule.validDate(date)) { element('calendarStatus').textContent = english ? 'Enter a valid date.' : '올바른 날짜를 입력해주세요.'; return; }
    try {
      var latest = read();
      if (readFailed) throw new Error('Storage unavailable');
      var dates = addOnly ? schedule.clean(latest.dates.concat(date)) : schedule.toggle(latest.dates, date);
      var next = { dates: dates, updatedAt: Date.now() };
      localStorage.setItem(key, JSON.stringify(next));
      data = next;
      month = date.slice(0, 7);
      paint();
      element('calendarStatus').textContent = date + (dates.indexOf(date) >= 0 ? (english ? ' · Rest day saved.' : ' · 휴무일을 저장했습니다.') : (english ? ' · Rest day removed.' : ' · 휴무를 해제했습니다.'));
      if (!addOnly) host.querySelector('[data-rest-date="' + date + '"]').focus({ preventScroll: true });
    } catch (error) { element('calendarStatus').textContent = english ? 'Not saved. Browser storage may be full or disabled. Your previous schedule is unchanged.' : '저장하지 못했습니다. 저장 공간 또는 브라우저 설정을 확인해주세요. 기존 일정은 유지됩니다.'; }
  }
  host.addEventListener('click', function (event) {
    var step = event.target.closest('[data-month-step]');
    if (step) {
      var changed = new Date(month + '-01T00:00:00Z');
      changed.setUTCMonth(changed.getUTCMonth() + Number(step.dataset.monthStep));
      month = changed.toISOString().slice(0, 7); paint();
    }
    var day = event.target.closest('[data-rest-date]');
    if (editing && day) persist(day.dataset.restDate, false);
  });
  element('calendarToday').addEventListener('click', function () { today = schedule.today(); month = today.slice(0, 7); paint(); });
  if (editing) element('restDayForm').addEventListener('submit', function (event) { event.preventDefault(); persist(element('restDate').value, true); });
  window.addEventListener('storage', function (event) { if (event.key === key || event.key === null) { data = read(); paint(); } });
  window.addEventListener('pageshow', function () { data = read(); paint(); });
  paint();
})();
