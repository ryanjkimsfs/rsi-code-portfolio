(function (global) {
  'use strict';
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var parsed = new Date(value + 'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && value >= '1900-01-01' && value <= '2100-12-31';
  }
  function monthDays(year, month) {
    var count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Array.from({ length: count }, function (_, index) { return new Date(Date.UTC(year, month, index + 1)).toISOString().slice(0, 10); });
  }
  function today(now) {
    var parts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now || new Date());
    function part(name) { return parts.find(function (item) { return item.type === name; }).value; }
    return part('year') + '-' + part('month') + '-' + part('day');
  }
  function clean(dates) { return Array.from(new Set(Array.isArray(dates) ? dates.filter(validDate) : [])).sort(); }
  function toggle(dates, date) {
    if (!validDate(date)) throw new Error('Invalid date');
    var result = clean(dates);
    return result.indexOf(date) < 0 ? result.concat(date).sort() : result.filter(function (item) { return item !== date; });
  }
  function status(date, dates) {
    return { closed: clean(dates).indexOf(date) !== -1, holiday: global.MM.holidays.dates[date] || null };
  }
  global.MM.schedule = { validDate: validDate, monthDays: monthDays, today: today, clean: clean, toggle: toggle, status: status };
})(window);
