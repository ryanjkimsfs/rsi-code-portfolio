(function (global) {
  'use strict';
  var dates = {};
  function add(year, rows) {
    rows.forEach(function (row) { dates[year + '-' + row[0]] = { ko: row[1], en: row[2] }; });
  }
  [2026, 2027].forEach(function (year) {
    add(year, [
      ['01-01', '신정', "New Year's Day"], ['03-01', '삼일절', 'Independence Movement Day'],
      ['05-01', '노동절', 'Labour Day'], ['05-05', '어린이날', "Children's Day"],
      ['06-06', '현충일', 'Memorial Day'], ['07-17', '제헌절', 'Constitution Day'],
      ['08-15', '광복절', 'Liberation Day'], ['10-03', '개천절', 'National Foundation Day'],
      ['10-09', '한글날', 'Hangeul Day'], ['12-25', '성탄절', 'Christmas Day']
    ]);
  });
  add(2026, [
    ['02-16', '설 연휴', 'Seollal holiday'], ['02-17', '설날', 'Seollal'], ['02-18', '설 연휴', 'Seollal holiday'],
    ['03-02', '대체공휴일·삼일절', 'Substitute holiday · Independence Movement Day'],
    ['05-24', '부처님오신날', "Buddha's Birthday"], ['05-25', '대체공휴일·부처님오신날', "Substitute holiday · Buddha's Birthday"],
    ['06-03', '지방선거일', 'Local election day'], ['08-17', '대체공휴일·광복절', 'Substitute holiday · Liberation Day'],
    ['09-24', '추석 연휴', 'Chuseok holiday'], ['09-25', '추석', 'Chuseok'], ['09-26', '추석 연휴', 'Chuseok holiday'],
    ['10-05', '대체공휴일·개천절', 'Substitute holiday · National Foundation Day']
  ]);
  add(2027, [
    ['02-06', '설 연휴', 'Seollal holiday'], ['02-07', '설날', 'Seollal'], ['02-08', '설 연휴', 'Seollal holiday'],
    ['02-09', '대체공휴일·설날', 'Substitute holiday · Seollal'], ['05-03', '대체공휴일·노동절', 'Substitute holiday · Labour Day'],
    ['05-13', '부처님오신날', "Buddha's Birthday"], ['07-19', '대체공휴일·제헌절', 'Substitute holiday · Constitution Day'],
    ['08-16', '대체공휴일·광복절', 'Substitute holiday · Liberation Day'],
    ['09-14', '추석 연휴', 'Chuseok holiday'], ['09-15', '추석', 'Chuseok'], ['09-16', '추석 연휴', 'Chuseok holiday'],
    ['10-04', '대체공휴일·개천절', 'Substitute holiday · National Foundation Day'],
    ['10-11', '대체공휴일·한글날', 'Substitute holiday · Hangeul Day'], ['12-27', '대체공휴일·성탄절', 'Substitute holiday · Christmas Day']
  ]);
  global.MM.holidays = { dates: dates, years: [2026, 2027], reviewedAt: '2026-09-21' };
})(window);
