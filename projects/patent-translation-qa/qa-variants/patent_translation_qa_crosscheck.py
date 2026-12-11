# -*- coding: utf-8 -*-
"""
patent_translation_qa.py
========================================================================
특허 번역 품질 검수(QA) 도구 — 단일 파일 프로그램

목적
----
국문 특허명세서(원문)와 AI가 영어로 번역한 결과물을 비교하여,
(1) 영문 번역을 다시 한국어로 역번역(back-translation)하고,
(2) 원문과 대조하여 오류·누락·지침 위반을 탐지한 뒤,
(3) 4개 열(원문 / AI 영문 번역 / 1차 오류 / 비문 오류)로 구성된
    엑셀 스프레드시트(.xlsx)를 생성한다.
    · C열(1차 오류) — 단락번호 불일치·누락, 내용 누락, 환각, 부재번호,
      수치·범위, 미번역 한국어 등 원문 대조에서 나오는 오류.
    · D열(비문 오류) — 영문 자체의 문법·어법 파손(주술 불일치, 성분 결락,
      관사·전치사·단복수 오용, 구두점 오류, 한국어 어순 잔존 등).

검수 기준은 함께 제공된 translation_prompt.docx 의 지침 전체와,
공신력 있는 미국 특허사무소/USPTO 실무(MPEP 606, 608.01(b) 등)에서
통용되는 표현·구문 관례를 기반으로 한다.

핵심 검수 항목(요약)
--------------------
- 직역 원칙 위반(의역), 내용 누락(주어/동사/목적어/수식어 등 어떤 요소든),
  환각(원문에 없는 부재번호·내용 추가)
- 단락 번호 4자리 유지, 누락/점프/병합 여부
- 문장 개수 보존(원문의 문장을 하나로 합치지 않았는지)
- 수치 범위 표현(이상/초과/이하/미만 → GE/GT/LE/LT)
- "~수 있다" → may (can 금지), 구체적 내용 섹션의 comprise→include/have
- 부재번호 괄호 제거(번호는 유지), 관사(a/an→the) 처리
- 대명사(it/this/that/they …) 회피
- 청구항 구조: "포함"→comprise, "x항에 있어서"→"The … of Claim x", 상기→the,
  선행 근거(antecedent basis), wherein 1회 사용
- 도면 설명 관례(FIG. x is a (view) illustrating …), 발명의 명칭 관례,
  요약서 관례, 섹션 제목 표준 변환, 특정 용어 변환표
- 서식 지침(FIG. x bold, 제목 대문자/bold 등)은 원문 서식 정보가 없으면
  텍스트 관점에서만 점검

사용법
------
[0] 웹 UI(로컬호스트) — 브라우저에서 업로드·다운로드
    python patent_translation_qa.py --serve            # http://127.0.0.1:8000 자동 열림
    # AI 플랫폼(GPT/Claude/Gemini)과 API 키는 브라우저 화면에서 직접 입력할 수 있다.
    # (환경변수를 미리 설정해 두면 자동으로 감지된다)
    # 포트 변경:  --port 9000

[1] 기본(오프라인) — API 키 없이 규칙 기반 점검만 수행
    python patent_translation_qa.py -k 원문.docx -e 번역.docx -o 검수결과.xlsx

[2] 심층 검수(권장) — 역번역 + '단어/구 단위 누락' 의미 대조까지 수행
    export OPENAI_API_KEY="sk-..."        # 키는 환경변수로만 전달(코드에 저장 금지)
    python patent_translation_qa.py -k 원문.docx -e 번역.docx \
        -o 검수결과.xlsx --llm

    # Claude 를 쓰려면:  export ANTHROPIC_API_KEY="sk-ant-..."  후  --llm
    # Gemini 를 쓰려면:  export GEMINI_API_KEY="AIza..."        후  --llm
    #   (GOOGLE_API_KEY 도 인식한다)
    # 키를 인자로 직접 넘기려면:  --api-key "..."  (셸 히스토리에 남는 점 주의)
    # 공급자/모델 강제 지정:  --provider gemini --model gemini-2.5-pro
    # 영문 파일 대신 .txt 도 허용. 인자 생략 시 현재 폴더에서 대화형 선택.

의존성
------
    pip install openpyxl        # 필수(스프레드시트 생성)
    pip install flask           # 웹 UI(--serve) 를 쓸 때만 필요
    # LLM 호출은 표준 라이브러리(urllib)만 사용하므로 추가 패키지가 필요 없습니다.

동작 모드 비교
--------------
    오프라인(기본) : 단락번호 오기/누락, 미번역 한국어, 부재번호 누락, 수치값 누락,
                     수치범위(이상/이하) 변경, 원문 제공 영문({ }) 미준수
                     → '사실 확인이 가능한' 오류만 보고. 추정성 '누락 의심'은 하지 않음.
                     문장 속 미세한 단어 누락 탐지는 --llm 이 담당.
    --llm 심층     : 위 항목 + 영문을 역번역하여 원문을 의미 단위로 1:1 대조,
                     빠진 단어/구/절을 원문 표현 그대로 인용해 보고.
                     동의어·환언은 정상으로 처리(오탐 억제).

보안 주의
---------
    API 키는 절대 이 파일에 하드코딩하지 마십시오. 반드시 환경변수로 전달하며,
    키가 외부에 노출되었다면 즉시 폐기(revoke) 후 재발급하십시오.
========================================================================
"""

import argparse
import json
import os
import random
import re
import sys
import time
import zipfile
from dataclasses import dataclass, field
from threading import Lock
from typing import List, Optional, Dict, Any

# ----------------------------------------------------------------------
# 사용 모델 (최신·최상위 Claude 모델)
# ----------------------------------------------------------------------
MODEL_ID = "claude-opus-5"                  # Anthropic 기본 모델
DEFAULT_OPENAI_MODEL = "gpt-5.6-luna"       # OpenAI 기본 모델(--model 로 변경 가능)
DEFAULT_GEMINI_MODEL = "gemini-3.1-pro-preview"     # Google Gemini 기본 모델

# ----------------------------------------------------------------------
# 지원 언어(원문/번역 대상): 이 4개로 제한한다.
# ----------------------------------------------------------------------
LANGUAGES = {
    "korean":   {"ko": "한국어", "en": "Korean",   "self": "한국어"},
    "japanese": {"ko": "일본어", "en": "Japanese", "self": "日本語"},
    "chinese":  {"ko": "중국어", "en": "Chinese",  "self": "中文"},
    "english":  {"ko": "영어",   "en": "English",  "self": "English"},
}
DEFAULT_SOURCE_LANG = "korean"
DEFAULT_TARGET_LANG = "english"


def lang_ko(code: str) -> str:
    return LANGUAGES.get(code, {}).get("ko", code)


def lang_en(code: str) -> str:
    return LANGUAGES.get(code, {}).get("en", code)


def normalize_lang(v: Optional[str], default: str) -> str:
    """다양한 입력(korean/ko/한국어/日本語 등)을 표준 코드로 정규화."""
    if not v:
        return default
    s = str(v).strip().lower()
    if s in LANGUAGES:
        return s
    alias = {
        "ko": "korean", "kor": "korean", "한국어": "korean", "국문": "korean",
        "ja": "japanese", "jp": "japanese", "jpn": "japanese", "일본어": "japanese",
        "日本語": "japanese", "일어": "japanese",
        "zh": "chinese", "cn": "chinese", "chi": "chinese", "중국어": "chinese",
        "中文": "chinese", "中国語": "chinese",
        "en": "english", "eng": "english", "영어": "english", "영문": "english",
    }
    return alias.get(s, default)
# 모델에 따라 노출되는 API 버전이 달라 순서대로 시도한다(404 시 다음 버전).
GEMINI_API_VERSIONS = ("v1beta", "v1")

# 공급자별 (기본 모델, 환경변수 이름, 호출 함수 이름)
PROVIDERS = ("openai", "anthropic", "gemini")
PROVIDER_LABEL = {"openai": "OpenAI (GPT)",
                  "anthropic": "Anthropic (Claude)",
                  "gemini": "Google (Gemini)"}
PROVIDER_ENV = {"openai": "OPENAI_API_KEY",
                "anthropic": "ANTHROPIC_API_KEY",
                "gemini": "GEMINI_API_KEY"}     # GOOGLE_API_KEY 도 인식

# ======================================================================
# 1. 지침(RULES) — translation_prompt.docx 의 지침을 코드에 내장.
#    Claude 검수 시 system 프롬프트로 주입되며, 규칙 기반 점검의 근거이기도 함.
# ======================================================================
GUIDELINES = r"""
[번역가의 역할] 당신은 한국어 특허명세서를 영어로 번역하는 일류 미국 특허 변호사이며,
지금은 '검수자'로서 AI 영문 번역을 원문 국문과 1:1 대조하여 오류를 찾아낸다.

[검수 기준 — translation_prompt.docx 지침 전체]
A. 일반/스타일
  A1. 번역은 직역이어야 함(의역 금지). 단, 아래 세부 규칙이 있으면 세부 규칙 우선.
  A2. 어떤 내용도 생략 금지. 원문의 모든 세부 사항 전달(주어-동사-목적어, 수식어,
      부사구, 열거 항목 등 어느 하나라도 누락되면 반드시 지적).
  A3. 각 한국어 용어에 대해 문서 전체에서 동일한 영어 용어를 일관되게 사용.
  A4. 원문이 전부 영어인 단락은 번역하지 말고 그대로 반환. 원문 영어 청구항이 있으면
      그 용어/표현/구조를 국문 청구항·상세설명 번역에 반영.
  A5. 수치 범위: "이상"→greater than or equal to, "초과"→greater than,
      "이하"→less than or equal to, "미만"→less than.
  A6. 번역 후 한국어가 남아 있으면 안 됨(미번역 잔존 금지).
B. 명사/대명사 명확성
  B1. it, this, that, they, them, those 등 대명사 회피 → 실제 용어/문구로 대체.
C. 단락 번호(강제 제약)
  C1. 원문과 동일한 4자리 단락 번호를 그대로 유지. 병합/재번호 금지.
  C2. [0001]부터 1씩 증가, 누락/점프 금지. 원문 [xxxx]는 번역문에도 [xxxx]로 존재.
  C3. [xxx] 뒤 공백 1개 후 영문 시작(줄바꿈 없음). 청구항 번호 "1." 뒤에도 공백 1개.
D. 문장 경계 유지
  D1. 한 단락/괄호 섹션 내 여러 문장을 하나로 결합 금지. 문장 개수 보존.
E. 표준 표현
  E1. "~ 수 있다" → "may + 동사"(can 금지).
  E2. 도면의 간단한 설명: "도 x는 ~하기 위한/나타내는 도면이다" → "FIG. x is a diagram
      illustrating …". 뷰 유형이면 "FIG. x is a [view] illustrating …"
      (단면도→cross-sectional view, 사시도→perspective view). "for explaining" 직역 회피.
F. 부재번호/괄호
  F1. 부재번호 괄호는 영어에서 제거하되 번호 자체는 유지. 예: "웨이퍼(WF)"→"wafer WF",
      "단계(S100)"→"process S100"(괄호 없음). 부재번호는 숫자 없이 알파벳만일 수도 있음.
  F2. 부재번호용이 아닌 괄호는 유지. 예: "측면 방향(예: +Y 방향)"→"(e.g., in a +Y direction)".
  F3. (CRITICAL) 원문에 없는 부재번호(숫자/알파벳)를 일관성 목적으로 임의 삽입(환각) 절대 금지.
      원문에 눈에 보이는 1:1 부재번호만 번역.
G. 상세한 설명(발명을 실시하기 위한 구체적인 내용)
  G1. 용어 뒤 부재번호가 오면 관사(a/the) 필수. 최초 도입 시 a/an, 재참조 시 the.
      (물질명사 등 관사가 문법상 틀린 경우 예외)
  G2. 구체적 내용 섹션에서는 comprise 대신 include 또는 have. 폐쇄형(composed of) 지양.
  G3. 일반 동사 지양, "may + 동사"(may include, may provide 등) 사용.
H. 숫자/기호/방정식: 변경·생략 금지, 정확히 그대로.
I. 청구항 구조
  I1. 청구항의 "포함" → "comprise".
  I2. "x항에 있어서" → "The [대상 발명] of Claim x."
  I3. 청구항의 "상기" → "the".
  I4. 선행 근거(antecedent basis): 이미 도입된 요소는 the, (직·간접) 인용하지 않으면 a/an 재도입.
  I5. wherein 여러 개면 wherein은 1회만. 후속 절은 쉼표+등위접속사로 연결.
  I6. 원 문장 구조 최대한 유지하되 명확성/권리행사 가능성 확보.
J. 미국 실무 일관성
  J1. 모호한 용어는 가장 정확한 법적/기술적 미국 대응어 선택.
  J2. 복잡한 문장도 논리적 주어-동사-목적어 흐름 유지.
K. 배경기술/관련기술 섹션
  K1. "there is a need for" 대신 "it is desirable to".
  K2. 이 섹션에서 embodiment, present invention, present disclosure, application 사용 회피.
L. 발명의 분야: 개념/실시예를 복수형으로(Embodiments, Aspects of some embodiments).
M. 비한정 언어: 배경/관련기술 제외하고 제한적/전환적 단어(in addition, on the other hand,
   since, alternatively, of course)를 중립적 용어(for example, because, in some embodiments)로 대체.
N. 섹션 제목 표준 변환
   【발명의 설명】→DESCRIPTION, 【발명의 명칭】→TITLE OF THE INVENTION,
   【기술분야】→TECHNICAL FIELD, 【발명의 배경이 되는 기술】→BACKGROUND,
   【선행기술문헌】→PRIOR ART DOCUMENT, 【발명의 내용】→DISCLOSURE OF THE INVENTION,
   【해결하고자 하는 과제】→PROBLEMS TO BE SOLVED BY THE INVENTION,
   【과제의 해결 수단】→SUMMARY, 【발명의 효과】→EFFECT OF THE INVENTION,
   【도면의 간단한 설명】→BRIEF DESCRIPTION OF THE DRAWINGS,
   【발명을 실시하기 위한 구체적인 내용】→DETAILED DESCRIPTION,
   【부호의 설명】→EXPLANATION OF CODES, 【청구범위】→WE CLAIM,
   【요약서】【요약】→ABSTRACT, 【청구항 x】→"x."
O. 특정 용어 변환
   "일 실시예"→"an exemplary embodiment"(one embodiment 아님),
   "일 예시"→"an example"(one example 아님), "내지"→"-"(110 내지 140→110-140),
   "특정"→"specific", "본 발명"→"present disclosure",
   "제1-1"/"제n-m"→"(1-1)-th"/"(n-m)-th".
P. 특수 문자/미번역
   P1. 【 】 대괄호는 최종 영문에서 삭제.
   P2. "삭제된 이미지"는 번역하지 말고 "삭제된 이미지" 그대로 둠.
Q. 발명의 명칭(MPEP 606)
   Q1. 간결하되 충분히 설명적. 관사(a/an/the)로 시작 금지, 가급적 관사 사용 회피.
   Q2. Improved, Improvement, New, Novel, Related to, Design, Ornamental 등 금지어 사용 금지.
   Q3. 너무 단순한 명칭(예: Semiconductor Device) 및 너무 상세한 명칭 회피.
   Q4. 우선순위: 먼저 직역 → 위반 시 직역은 그대로 두고 문서 말미 'Comments on Guideline
       Conformance'에 위반 사항 기술.
R. 요약서(MPEP 608.01(b))
   R1. 하나의 명확·간결한 서술형 단락. 50~150자, 15줄 이내.
   R2. 금지 용어: means, said, comprise, comprising, invention, wherein.
   R3. 금지 도입 문구: "The disclosure concerns/describes", "Disclosed is/are",
       "The present disclosure relates", "This invention discloses", "Provided is/are" 등.
   R4. 우선순위: 직역 우선 → 위반 시 직역 유지 + 말미 코멘트.
S. 서식(원문 서식 대비 확인 가능한 범위에서)
   S1. 도면 번호 "FIG. x"는 bold. 전체 font Calibri, 크기 11.
   S2. 발명의 명칭 및 【 】로 묶인 용어는 대문자+bold(명칭은 전부 대문자).
   S3. 【 】 소제목 바로 윗줄에 단락번호 없는 1줄 공백.
   S4. 모든 단락: 양쪽 맞춤, 첫줄 들여쓰기 1.27cm, 줄간격 2줄.

[검수 태도]
- 사소해 보여도 원문의 어떤 요소(주어/동사/목적어/수식어/열거항목/조사 의미/부사구)라도
  영문에서 빠졌으면 '누락'으로 반드시 표시한다.
- 원문에 없는 정보가 영문에 추가되었으면 '환각/추가'로 표시한다.
- 코멘트는 반드시 한국어로 작성하고, 필요 시 1문장 근거(왜 오류인지, 어떤 지침/미국 실무에
  어긋나는지)를 덧붙인다. 오류가 없으면 "이상 없음"이라고만 쓴다.
"""

# ======================================================================
# 2. DOCX / 텍스트 읽기
# ======================================================================
# <w:t> 텍스트 요소만 매칭. (?:\s[^>]*)? 로 <w:tab .../> 오매칭을 방지한다.
_WT_RE = re.compile(r"<w:t(?:\s[^>]*)?>(.*?)</w:t>", re.S)
_PARA_RE = re.compile(r"<w:p[ >].*?</w:p>", re.S)
_TAB_RE = re.compile(r"<w:tab[^>]*/>")
_BR_RE = re.compile(r"<w:br[^>]*/>")


def _unescape_xml(s: str) -> str:
    return (
        s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", '"')
        .replace("&apos;", "'")
    )


def read_docx_paragraphs(path: str) -> List[str]:
    """docx 에서 단락 단위 텍스트 리스트를 추출한다."""
    with zipfile.ZipFile(path) as z:
        xml = z.read("word/document.xml").decode("utf-8", errors="replace")
    paras = []
    for pmatch in _PARA_RE.findall(xml):
        # 탭/줄바꿈을 공백으로 치환한 뒤 텍스트 조각을 합침
        chunk = _TAB_RE.sub("\t", pmatch)
        chunk = _BR_RE.sub("\n", chunk)
        texts = _WT_RE.findall(chunk)
        line = _unescape_xml("".join(texts))
        paras.append(line.rstrip())
    return paras


def read_txt_paragraphs(path: str) -> List[str]:
    with open(path, encoding="utf-8", errors="replace") as f:
        return [ln.rstrip("\n") for ln in f]


def read_any(path: str) -> List[str]:
    ext = os.path.splitext(path)[1].lower()
    if ext == ".docx":
        return read_docx_paragraphs(path)
    return read_txt_paragraphs(path)


# ======================================================================
# 3. 라인/단락 정규화 및 정렬(alignment)
# ======================================================================
# 단락번호: [0001] 반각 대괄호 및 【0001】 전각 대괄호(이미 번호가 있는 국문) 모두 인식.
# (청구항 【청구항 1】 은 숫자 앞에 '청구항'이 있어 여기에 걸리지 않는다.)
PARA_NUM_RE = re.compile(r"[\[【]\s*(\d{3,4})\s*[\]】]")
CLAIM_HDR_RE = re.compile(r"【\s*청구항\s*(\d+)\s*】")
CLAIM_EN_RE = re.compile(r"^\s*(\d+)\.\s")
SECTION_RE = re.compile(r"【([^】]+)】")


@dataclass
class Segment:
    """정렬 단위. key로 원문과 번역문을 매칭한다."""
    key: str            # 정렬 키 (예: 'P0001', 'CLAIM3', 'SEC:기술분야', 'ORD:12')
    kind: str           # 'para' | 'claim' | 'section' | 'text'
    text: str = ""      # 표시용 원문/번역문 텍스트
    section: str = ""   # 소속 섹션(canonical, 예: 'WE CLAIM', 'ABSTRACT')
    pnum: str = ""      # 단락번호(4자리 문자열), para 세그먼트에만


def _segment_key(line: str, ordinal: int) -> Segment:
    m = PARA_NUM_RE.search(line)
    if m:
        pnum = f"{int(m.group(1)):04d}"
        return Segment(key=f"P{pnum}", kind="para", pnum=pnum)
    m = CLAIM_HDR_RE.search(line)
    if m:
        return Segment(key=f"CLAIM{int(m.group(1))}", kind="claim")
    m = CLAIM_EN_RE.match(line)
    if m:  # 영문 청구항 번호 라인("1. ...") — 본문이 길어도 청구항으로 인식
        return Segment(key=f"CLAIM{int(m.group(1))}", kind="claim")
    m = SECTION_RE.search(line)
    if m:
        return Segment(key=f"SEC:{m.group(1).strip()}", kind="section")
    return Segment(key=f"ORD:{ordinal}", kind="text")


# 섹션 제목 표준 변환표 (영문 → 한글 원제목 역매핑에 사용)
SECTION_MAP = {
    "발명의 설명": "DESCRIPTION",
    "발명의 명칭": "TITLE OF THE INVENTION",
    "기술분야": "TECHNICAL FIELD",
    "발명의 배경이 되는 기술": "BACKGROUND",
    "선행기술문헌": "PRIOR ART DOCUMENT",
    "발명의 내용": "DISCLOSURE OF THE INVENTION",
    "해결하고자 하는 과제": "PROBLEMS TO BE SOLVED BY THE INVENTION",
    "과제의 해결 수단": "SUMMARY",
    "발명의 효과": "EFFECT OF THE INVENTION",
    "도면의 간단한 설명": "BRIEF DESCRIPTION OF THE DRAWINGS",
    "발명을 실시하기 위한 구체적인 내용": "DETAILED DESCRIPTION",
    "부호의 설명": "EXPLANATION OF CODES",
    "청구범위": "WE CLAIM",
    "요약서": "ABSTRACT",
    "요약": "ABSTRACT",
}


@dataclass
class Row:
    korean: str
    english: str
    comment: str = ""          # 규칙/정렬 단계에서 만들어진 기본 코멘트(C열: 1차 오류)
    comment_grammar: str = ""  # D열: 비문(문법·어법) 관련 코멘트
    kind: str = "text"
    key: str = ""
    # LLM 검수 결과(2단계 검증을 거쳐 최종 코멘트로 합성됨)
    omissions: List[str] = field(default_factory=list)
    errors: List[str] = field(default_factory=list)
    grammar: List[str] = field(default_factory=list)   # 비문 지적(D열)
    back_translation: str = ""


# 영문 라인에서 표준 섹션 제목을 역으로 식별하기 위한 (영문→canonical) 표
_EN_SECTION_LOOKUP = {v.lower(): v for v in SECTION_MAP.values()}

# 일본 출원(JPUS) 등에서 흔한 '변형 표기'를 표준 canonical 로 잇는 별칭
# (공백은 아래 정규화에서 제거되므로 여기서는 붙여 쓴 형태로 적는다).
_SECTION_ALIASES = {
    "명세서": "DESCRIPTION",
    "배경기술": "BACKGROUND",
    "발명의배경이되는기술": "BACKGROUND",
    "발명의개요": "DISCLOSURE OF THE INVENTION",
    "발명의내용": "DISCLOSURE OF THE INVENTION",
    "발명이해결하고자하는과제": "PROBLEMS TO BE SOLVED BY THE INVENTION",
    "해결하고자하는과제": "PROBLEMS TO BE SOLVED BY THE INVENTION",
    "과제를해결하기위한수단": "SUMMARY",
    "과제의해결수단": "SUMMARY",
    "발명을실시하기위한형태": "DETAILED DESCRIPTION",
    "발명을실시하기위한구체적인내용": "DETAILED DESCRIPTION",
    "청구의범위": "WE CLAIM",
    "특허청구범위": "WE CLAIM",
}
# SECTION_MAP + 별칭을 '공백 제거' 정규화 키로 통합한 조회표
_SECTION_NORM = {re.sub(r"\s+", "", k): v for k, v in SECTION_MAP.items()}
_SECTION_NORM.update(_SECTION_ALIASES)


def _canonical_section_kr(line: str) -> Optional[str]:
    m = SECTION_RE.search(line)
    if not m:
        return None
    name = m.group(1).strip()
    # 【청구항 x】 는 청구범위 섹션에 속함
    if name.startswith("청구항"):
        return "WE CLAIM"
    # 공백 변형(기술 분야)·표기 변형(청구의 범위)까지 정규화하여 조회
    return _SECTION_NORM.get(re.sub(r"\s+", "", name))


def _canonical_section_en(line: str) -> Optional[str]:
    s = line.strip()
    if len(s) > 60:  # 섹션 제목은 짧다
        return None
    low = s.lower().rstrip(".")
    return _EN_SECTION_LOOKUP.get(low)


def _marker_is(markers, canon: str) -> bool:
    """정규화된 마커 집합 중 하나라도 지정 canonical 섹션으로 해석되면 True."""
    return any(_SECTION_NORM.get(mk) == canon for mk in markers)


def _align_paragraphs(kr_paras: List[Segment], en_paras: List[Segment]):
    """
    한국어/영문 '단락번호' 세그먼트를 번호 시퀀스 기준으로 정렬(diff)한다.
    - 번호가 일치하면 1:1 대응
    - 번호가 어긋나면(치환) 같은 위치끼리 나란히 짝지어 '불일치'로 표시
      → 사람이 줄 단위로 좌우를 비교하기 쉽도록
    - 한쪽에만 있는 단락은 '누락'(원문에만) 또는 '추가/환각'(영문에만)으로 표시
    반환:
      pair: {id(kr_seg): (영문 텍스트, 코멘트)}
      inserts: {kr_index: [영문 전용 세그먼트,...]}  # 해당 kr 단락 '앞'에 삽입
    """
    import difflib
    a = [s.pnum for s in kr_paras]
    b = [s.pnum for s in en_paras]
    sm = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    pair: Dict[int, Any] = {}
    inserts: Dict[int, List[Segment]] = {}

    def add_insert(idx, seg):
        inserts.setdefault(idx, []).append(seg)

    def miss_note(pn):
        return (f"[단락 누락] 원문 단락 [{pn}]에 대응하는 영문 단락이 없습니다. "
                "단락 병합/누락 여부를 확인하십시오(지침 C2/A2 위반).")

    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                pair[id(kr_paras[i1 + k])] = (en_paras[j1 + k].text, "")
        elif tag == "delete":
            for k in range(i1, i2):
                pair[id(kr_paras[k])] = ("", miss_note(kr_paras[k].pnum))
        elif tag == "insert":
            for k in range(j1, j2):
                add_insert(i1, en_paras[k])
        elif tag == "replace":
            n, m = i2 - i1, j2 - j1
            c = min(n, m)
            for k in range(c):
                krs, ens = kr_paras[i1 + k], en_paras[j1 + k]
                note = (f"[단락번호 불일치] 원문 [{krs.pnum}] ↔ 영문 [{ens.pnum}] — "
                        "단락 번호가 어긋납니다(C1/C2). 좌우 내용이 서로 대응하는지 확인하십시오.")
                pair[id(krs)] = (ens.text, note)
            for k in range(c, n):  # 원문에만 남은 단락
                krs = kr_paras[i1 + k]
                pair[id(krs)] = ("", miss_note(krs.pnum))
            for k in range(c, m):  # 영문에만 남은 단락
                add_insert(i2, en_paras[j1 + k])
    return pair, inserts


def build_rows(kr_lines: List[str], en_lines: List[str]) -> List[Row]:
    """
    원문 국문과 영문 번역을 섹션 인식(section-aware) + 단락번호 diff 방식으로 정렬한다.
    - 단락번호([xxxx])는 번호 시퀀스 diff 로 정렬 → 누락/불일치/추가를 줄 단위로 나란히 표시
    - 그 외 텍스트/청구항은 '같은 섹션 내' 등장 순서(ordinal)로 순차 매칭
    """
    def index(lines, is_en):
        segs = []
        current = "DESCRIPTION"
        for ln in lines:
            if not ln.strip():
                continue
            canon = _canonical_section_en(ln) if is_en else _canonical_section_kr(ln)
            if canon:
                current = canon
            seg = _segment_key(ln, 0)
            seg.text = ln
            seg.section = current
            segs.append(seg)
        return segs

    kr_segs = index(kr_lines, is_en=False)
    en_segs = index(en_lines, is_en=True)

    # 단락번호 세그먼트 diff 정렬
    kr_paras = [s for s in kr_segs if s.kind == "para"]
    en_paras = [s for s in en_segs if s.kind == "para"]
    pair, inserts = _align_paragraphs(kr_paras, en_paras)
    kr_para_index = {id(s): i for i, s in enumerate(kr_paras)}

    # 영문 비단락 세그먼트를 섹션별 순차 리스트로 그룹핑
    en_by_section: Dict[str, List[Segment]] = {}
    for s in en_segs:
        if s.kind == "para":
            continue
        en_by_section.setdefault(s.section, []).append(s)
    sec_ptr: Dict[str, int] = {}

    def emit_inserts(idx, rows):
        for es in inserts.get(idx, []):
            rows.append(Row(
                korean="", english=es.text, kind="para", key=es.key,
                comment=f"[단락 추가/환각] 영문에만 존재하는 단락 [{es.pnum}]입니다. "
                        "원문에 없는 내용이 추가되었는지 확인하십시오(F3/A2)."))

    rows: List[Row] = []
    last_section_canon = None
    for seg in kr_segs:
        sec = seg.section
        # 【요약서】와 【요약】처럼 연속된 두 개의 한국어 제목이 하나의 영문 제목(ABSTRACT)에
        # 대응하는 경우, 두 번째 제목은 영문 세그먼트를 소비하지 않아야 이후 정렬이 밀리지 않는다.
        if seg.kind == "section":
            canon = _canonical_section_kr(seg.text)
            if canon and canon == last_section_canon:
                rows.append(Row(korean=seg.text, english="", kind="section",
                                key=seg.key,
                                comment=f"(앞 제목과 함께 영문 '{canon}' 하나로 통합 — 정상)"))
                continue
            last_section_canon = canon
        if seg.kind == "para":
            idx = kr_para_index[id(seg)]
            emit_inserts(idx, rows)  # 이 단락 앞에 올 영문 전용 단락 먼저
            en_text, note = pair.get(id(seg), ("", ""))
            rows.append(Row(korean=seg.text, english=en_text,
                            kind="para", key=seg.key, comment=note))
        elif CLAIM_HDR_RE.search(seg.text):
            m = CLAIM_HDR_RE.search(seg.text)
            bucket = en_by_section.get(sec, [])
            i = sec_ptr.get(sec, 0)
            body_after = seg.text[m.end():].strip()   # 【청구항 N】 뒤 프리앰블 유무
            if body_after:
                # 예: "【청구항 1】기판을 처리하는 …방법으로서," 처럼 라벨과 프리앰블이
                # 한 줄에 있는 경우 → 영문의 "N. …" 프리앰블 세그먼트와 1:1로 대응(소비).
                en_text = bucket[i].text if i < len(bucket) else ""
                if i < len(bucket):
                    sec_ptr[sec] = i + 1
                rows.append(Row(korean=seg.text, english=en_text,
                                kind="claim", key=seg.key))
            else:
                # 라벨만 단독으로 있는 경우 → 영문은 번호를 프리앰블에 합치므로 소비하지 않고
                # 대응 번호만 참고로 표시(다음 국문 프리앰블 줄이 영문 "N. …" 를 가져감).
                hint = ""
                if i < len(bucket) and re.match(rf"\s*{m.group(1)}\s*\.", bucket[i].text):
                    hint = f"(대응 영문 청구항 {m.group(1)}.)"
                rows.append(Row(korean=seg.text, english=hint,
                                kind="claim", key=seg.key))
        else:
            bucket = en_by_section.get(sec, [])
            i = sec_ptr.get(sec, 0)
            en_text = bucket[i].text if i < len(bucket) else ""
            if i < len(bucket):
                sec_ptr[sec] = i + 1
            rows.append(Row(korean=seg.text, english=en_text,
                            kind=seg.kind, key=seg.key))

    emit_inserts(len(kr_paras), rows)  # 맨 끝에 남은 영문 전용 단락
    return rows


# ======================================================================
# 4. 규칙 기반(오프라인) 1차 자동 점검
# ======================================================================
CAN_RE = re.compile(r"\bcan\s+(be|include|have|provide|comprise|generate|output|form)\b", re.I)
PAREN_REF_RE = re.compile(r"\(\s*[A-Za-z]{0,3}\d{1,4}[A-Za-z]?\s*\)")  # (100), (S100), (WF1)

# 배경/관련기술 섹션에서 회피해야 하는 표현
BACKGROUND_AVOID = ["embodiment", "present invention", "present disclosure", "application"]
# 제한적/전환적 단어 → 중립 표현 권장(배경기술 제외)
TRANSITIONAL = {
    "in addition": "for example 등 중립 표현",
    "on the other hand": "중립 표현",
    "since": "because",
    "alternatively": "in some embodiments",
    "of course": "삭제/중립화",
}
# 요약서 금지 용어(R2) 및 금지 도입 문구(R3)
ABSTRACT_BAN_WORDS = ["means", "said", "comprise", "comprising", "invention", "wherein"]
ABSTRACT_BAN_PHRASES = [
    "the disclosure concerns", "the disclosure defined by this invention",
    "the disclosure describes", "disclosed is", "disclosed are",
    "is disclosed", "are disclosed", "the present disclosure relates",
    "this invention discloses", "provided is", "provided are",
]
# 발명의 명칭 금지어(Q2)
TITLE_BAN = ["improved", "improvement", "new", "novel", "related to",
             "design", "ornamental"]
# 특정 용어 변환 검증표: (원문 한국어, 기대 영문, 금지 영문(있으면))
TERM_MAP = [
    ("일 실시예", "exemplary embodiment", "one embodiment"),
    ("일 예시", "an example", "one example"),
    ("본 발명", "present disclosure", None),
    ("특정", "specific", None),
]


def _has_word(text: str, word: str) -> bool:
    return re.search(r"\b" + re.escape(word) + r"\b", text, re.I) is not None


def _section_context(kr: str) -> str:
    """세그먼트가 어떤 섹션에 속하는지 대략 추정(제목 라인일 때)."""
    m = SECTION_RE.search(kr)
    return m.group(1).strip() if m else ""


# 부재번호 추출: 괄호로 묶인 숫자/알파벳 부호 (예: (110), (S100), (WF), (1-1))
KR_REF_RE = re.compile(r"[\(（]\s*([0-9A-Za-z][0-9A-Za-z\-]{0,6})\s*[\)）]")
# 정당한(부재번호 아님) 괄호 내용은 제외: 예/i.e./단위/한글 설명 등
_REF_STOP = re.compile(r"[가-힣]| |예|e\.g|i\.e|=|/|\+|%", re.I)


def _extract_ref_numbers(kr: str) -> List[str]:
    """원문 괄호 안의 부재번호만 추출(숫자 포함 또는 대문자 부호)."""
    out = []
    for tok in KR_REF_RE.findall(kr):
        t = tok.strip()
        if _REF_STOP.search(t):
            continue
        # 부재번호로 인정: 숫자를 포함하거나, 전부 대문자 알파벳(WF, PL, BL 등)
        if re.search(r"\d", t) or (t.isalpha() and t.isupper()):
            out.append(t)
    return out


def rule_based_checks(row: Row, ctx: Optional[str] = None) -> List[str]:
    """
    ★ 의미(meaning)에 영향을 주는 '중대한' 오류만 보고한다.
    같은 의미의 표현 차이(대명사 사용, for example 등 전환어, may/can, include/comprise,
    one/exemplary 등 스타일 차이)는 의미 왜곡이 없으면 건너뛴다.
    중점: 필요한 단어/구성요소의 누락, 부재번호 오류, 수치 범위(권리범위)의 방향 변경,
          미번역 한국어, 단락 누락/불일치(정렬 단계에서 판정) 등.
    """
    notes = []
    kr, en = row.korean, row.english

    # 대응 영문 누락 (para 는 단락 diff 정렬이 이미 판정하므로 중복 표시하지 않음)
    if kr.strip() and not en.strip():
        if row.kind != "para" and not SECTION_RE.search(kr) and not re.match(r"^\s*도\s*\d*\s*$", kr):
            notes.append("[누락] 원문에 대응하는 영문 번역이 없습니다(문장/구성요소 통째 누락).")
        return notes

    # 청구항 라벨 행의 참고용 힌트('(대응 영문 청구항 N.)')는 실제 번역이 아니므로 검사 제외
    if en.strip().startswith("(대응 영문"):
        return notes

    if not en.strip():
        return notes

    # 1) 미번역 한국어 잔존 — 의미 전달 실패(중대)
    residual = re.sub(r"삭제된 이미지", "", en)
    if re.search(r"[가-힣]", residual):
        notes.append("[미번역] 영문에 번역되지 않은 한국어가 남아 있습니다.")

    # 2) 수치 범위(권리범위)의 방향 — 포함/미포함이 바뀌면 의미(범위)가 달라짐(중대)
    #    단, '이하/이상'이 '아래에서/이하 서술' 등 접속 부사로 쓰이는 경우가 있으므로
    #    반드시 '숫자(단위 포함)'가 바로 앞에 오는 경우에만 수치 범위로 판정한다.
    for kw, ok_terms in (
        ("이상", ["greater than or equal", "at least", "or more", "≥"]),
        ("초과", ["greater than", "more than", "exceed", ">"]),
        ("이하", ["less than or equal", "at most", "or less", "≤"]),
        ("미만", ["less than", "fewer than", "<"]),
    ):
        if re.search(r"\d\s*[%A-Za-z㎛㎜㎝℃°]*\s*" + kw, kr) \
                and not any(t in en.lower() for t in ok_terms):
            notes.append(f"[수치범위] 원문 수치 조건 '{kw}'의 경계 표현이 영문에서 확인되지 않습니다 "
                         f"— 경계 포함 여부(권리범위)가 바뀌지 않았는지 확인(A5).")

    # 3) 부재번호 누락/오기 — 도면부호가 빠지거나 바뀌면 지시대상이 흐려짐(중대)
    kr_refs = _extract_ref_numbers(kr)
    if kr_refs:
        missing = [t for t in kr_refs if not re.search(r"(?<![0-9A-Za-z])" + re.escape(t) + r"(?![0-9A-Za-z])", en)]
        # 중복 제거, 순서 유지
        seen, miss = set(), []
        for t in missing:
            if t not in seen:
                seen.add(t); miss.append(t)
        if miss:
            notes.append("[부재번호] 원문 부재번호 "
                         + ", ".join(miss)
                         + " 이(가) 영문에서 확인되지 않습니다 — 누락 또는 오기 여부 확인.")

    # ※ 분량/절 수 기반의 '누락 의심' 추정 검사는 제거되었다.
    #    같은 뜻을 짧게 옮기거나(한글 병기·전문용어), 한국어가 절을 잘게 나누는 특성 때문에
    #    오탐이 대부분이었고, 실제 누락은 LLM 의미 대조(--llm)가 훨씬 정확하게 잡는다.
    #    아래 검사는 '실제로 그 값이 없는지'를 확인하는 사실 기반 검사만 남긴다.
    alignment_reliable = (row.kind == "para" and bool(row.key) and en.strip())

    # 4) 숫자/수식 누락 — 원문의 숫자값이 영문에서 사라지면 의미 손실(중대)
    kr_numbers = set(re.findall(r"(?<![\[\d])\d+(?:\.\d+)?", re.sub(r"\[\d{3,4}\]", "", kr))) \
        if alignment_reliable else set()
    if kr_numbers:
        en_numbers = set(re.findall(r"\d+(?:\.\d+)?", en))
        lost = [n for n in kr_numbers if n not in en_numbers and len(n) >= 2]
        if lost and len(lost) <= 6:
            notes.append("[수치 누락] 원문 숫자 " + ", ".join(sorted(lost))
                         + " 이(가) 영문에서 확인되지 않습니다 — 값 누락/변경 여부 확인(H).")

    return notes


# ----------------------------------------------------------------------
# 4-B. 비문(문법·어법) 규칙 점검 — D열 전용
#      ※ 의미 누락이 아니라 '영문 자체가 문장으로 성립하는가'만 본다.
#         오탐을 피하기 위해 기계적으로 확실한 것만 검사한다.
# ----------------------------------------------------------------------
_GRAMMAR_TAG = "[비문]"

# 자음으로 시작하지만 모음처럼 읽히는 두문자·단어는 'an' 이 정상이므로 제외한다.
_AN_OK_CONSONANT = re.compile(r"^(hour|honest|honor|heir|x-?ray|[FHLMNRSX]\b)", re.I)


def grammar_checks(row: Row, ctx: Optional[str] = None) -> List[str]:
    """영문 번역문의 비문(문법 오류·어법 파손)을 점검한다. 반환: 지적 목록."""
    en = (row.english or "").strip()
    if not en or en.startswith("(대응 영문"):
        return []

    notes = []
    body = re.sub(r"\[\d{3,4}\]", "", en).strip()   # 단락번호는 검사 대상이 아님

    # 1) 같은 단어 연속 반복 (the the / of of)
    dup = re.findall(r"(?<![\w-])([A-Za-z]{1,12})\s+\1(?![\w-])", body, re.I)
    if dup:
        notes.append(f"{_GRAMMAR_TAG} 단어가 연속으로 중복되었습니다: "
                     + ", ".join(sorted({d.lower() for d in dup})))

    # 2) 관사 a/an 오용 (확실한 경우만)
    if re.search(r"(?<![\w-])a\s+[aeio][a-z]", body):
        m = re.search(r"(?<![\w-])a\s+([aeio][a-z]+)", body)
        notes.append(f"{_GRAMMAR_TAG} 모음으로 시작하는 단어 앞에 'a'가 쓰였습니다: "
                     f"a {m.group(1)} → an {m.group(1)}")
    m = re.search(r"(?<![\w-])an\s+([bcdgjkptvwyz][a-z]+)", body, re.I)
    if m and not _AN_OK_CONSONANT.match(m.group(1)):
        notes.append(f"{_GRAMMAR_TAG} 자음으로 시작하는 단어 앞에 'an'이 쓰였습니다: "
                     f"an {m.group(1)} → a {m.group(1)}")

    # 3) 구두점 앞 공백 / 마침표 뒤 공백 누락
    if re.search(r"\s+[,;.](\s|$)", body):
        notes.append(f"{_GRAMMAR_TAG} 구두점 앞에 불필요한 공백이 있습니다.")
    if re.search(r"[a-z]{2},[A-Za-z]", body):
        notes.append(f"{_GRAMMAR_TAG} 쉼표 뒤에 공백이 없습니다.")

    # 4) 괄호·따옴표 짝 불일치
    #    깊이(depth) 스캔으로 판정한다. 여는 괄호 없이 나온 ')' (예: 'a)', '4-1)' 같은
    #    열거 기호)는 무시하고, '(부재 96)' 처럼 정상적으로 닫힌 괄호는 짝으로 센다.
    #    → 특허문 특유의 '(구성요소 96)' 닫는 괄호를 열거기호로 오인하던 오탐을 제거.
    depth = 0
    unmatched_open = False
    for ch in body:
        if ch == "(":
            depth += 1
        elif ch == ")":
            if depth > 0:
                depth -= 1
            # depth==0 에서의 ')' 는 열거 기호로 보고 무시
    if depth > 0:            # 닫히지 않은 여는 괄호가 남음
        unmatched_open = True
    if unmatched_open:
        notes.append(f"{_GRAMMAR_TAG} 괄호의 짝이 맞지 않습니다(여는 괄호가 닫히지 않음).")
    if body.count('"') % 2:
        notes.append(f"{_GRAMMAR_TAG} 따옴표의 짝이 맞지 않습니다.")

    # ※ '소문자로 시작/마침표 없이 끝남' 검사는 넣지 않는다.
    #    세그먼트가 문장 단위로 쪼개지고, 요약·청구항의 구성요소 나열은
    #    소문자로 시작해 ';'로 이어지는 것이 미국 특허 실무상 정상이라
    #    오탐이 대부분이었다. 문장 성립 여부는 LLM 비문 검수(grammar)가 판정한다.

    return notes


# ======================================================================
# 5. LLM 심층 검수 (역번역 + 의미 대조) — OpenAI / Anthropic 모두 지원
#    ※ API 키는 코드에 저장하지 않고 환경변수에서만 읽는다.
#       OpenAI     : OPENAI_API_KEY
#       Anthropic  : ANTHROPIC_API_KEY
#       Gemini     : GEMINI_API_KEY (또는 GOOGLE_API_KEY)
#    ※ 웹 UI에서 사용자가 직접 입력한 키는 해당 요청 처리 중에만 메모리에서 사용된다.
# ======================================================================
BATCH_SIZE = 6      # 한 번의 호출로 검수할 행 수(작을수록 정확).
                    # 고정 지침은 SYSTEM_PROMPT 로 옮겨 프롬프트 캐싱되므로, 배치를 키워
                    # 지침 반복을 줄일 필요가 거의 없다. 오히려 배치가 커지면
                    # 'lost in the middle'로 중간 세그먼트 누락을 놓치므로 6 을 유지한다.
MAX_WORKERS = 6     # 동시 요청 수(속도)

# 공급자별 기본 동시 요청 수 / 분당 요청 수(RPM).
# Gemini 무료 등급은 RPM 제한이 매우 낮아(모델에 따라 5~15) 기본값을 보수적으로 잡는다.
PROVIDER_LIMITS = {
    "openai":    {"workers": 6, "rpm": 0},    # rpm 0 = 클라이언트측 제한 없음
    "anthropic": {"workers": 6, "rpm": 0},
    "gemini":    {"workers": 2, "rpm": 10},
}

# ─────────────────────────────────────────────────────────────────────
# 검수 원가 절감:
#  · (출력 토큰이 입력의 약 3배로 비싸므로) 역번역문(back_translation)은 내부
#    추론에만 쓰고 '출력하지 않도록' 하여 출력 토큰을 크게 줄인다.
#  · 지침은 user 메시지 '앞쪽'에 두고 세그먼트는 '뒤쪽'에 둔다(원본과 동일).
#    → 지침을 system 으로 옮기면 프롬프트 캐싱은 잘 되지만, 실측 결과 경계
#      세그먼트의 누락 탐지율이 떨어져(문맥 배치 변화) 정확도를 우선해 유지한다.
# ─────────────────────────────────────────────────────────────────────
def qa_system_prompt(src: str = "korean", tgt: str = "english") -> str:
    us = "미국 특허 변호사" if tgt == "english" else "특허 전문 번역 검수자"
    return (
        f"당신은 {lang_ko(src)}→{lang_ko(tgt)} 특허명세서 번역을 검수하는 일류 {us}이다. "
        f"원문({lang_ko(src)})에 있는 내용이 번역문({lang_ko(tgt)})에서 빠졌는지를 "
        "단어·구 단위까지 냉정하게 대조한다. "
        "동의어·환언 등 같은 의미의 표현 차이는 오류로 보지 않는다. "
        "반드시 유효한 JSON만 출력한다."
    )


def review_instructions(src: str = "korean", tgt: str = "english") -> str:
    """언어쌍(src→tgt)에 맞춘 검수 지침 본문. source=원문, target=번역문."""
    s, t = lang_ko(src), lang_ko(tgt)
    prac = "미국 특허 실무" if tgt == "english" else f"{t} 특허 실무"
    return f"""다음은 원문({s}, source)과 그 번역문({t}, target)의 정렬된 세그먼트들이다.
너의 최우선 임무는 **source 에 있는데 target 에서 빠진 내용(누락)을 찾아내는 것**이다.

작업 절차(각 세그먼트마다):
 1) target({t})을 머릿속으로 {s}로 '역번역'하여 source 와 대조하라.
    ★ 단, 역번역문 자체는 절대 출력하지 마라(내부 추론용). 출력은 발견된 항목만 낸다.
 2) source 를 의미 단위(주어·목적어·서술어·수식어·부사구·조건절·열거항목·수치·
    부재번호)로 잘게 쪼개고, 각 단위가 target 에 **의미상 존재하는지** 하나씩 대조하라.
 3) target 에 대응 표현이 없는 단위를 모두 찾아 omissions 배열에 기록하라.
    - 각 항목은 **빠진 부분만** source 에서 그대로 인용한다. **최대 25자 이내로 짧게** 쓰고,
      문장 전체를 통째로 인용하지 마라. 수식어 하나만 빠졌으면 그 수식어(와 피수식어)만 인용.
    - ★ 동의어/환언/어순 변경/의역은 '존재하는 것'으로 간주한다(누락 아님).
    - ★ 열거 항목(A, B, C 중 C가 빠짐), 수식어('실시간으로','자동으로'),
      조건절('~인 경우'), 목적어, 단위·수치가 빠진 경우는 반드시 누락으로 잡아라.

 ★★★ 누락으로 보고하기 전에 반드시 아래 검증을 거쳐라(오탐 엄금) ★★★
    (a) 후보를 찾았으면 **target 전체를 처음부터 다시 읽고**, 그 개념이 다른 단어·다른 어순·
        다른 품사로 표현돼 있지 않은지 확인하라. 조금이라도 대응 표현이 있으면 누락이 아니다.
    (b) 원문의 앞꾸밈(전치 수식)이 번역문의 뒤꾸밈(후치 수식)으로 바뀐 것은 정상이다(어순 차이).
    (c) 조사·관사·수동/능동 차이만이면 누락이 아니다.
    (d) 판단 기준은 오직 하나: **'개념 자체'가 target 어디에도 없으면 누락, 있으면 정상.**
    (e) 단, 형용사·부사 같은 **수식어 하나가 통째로 빠진 경우는 반드시 누락으로 보고하라.**
        예: '비효율적인 자원 배분' → "resource allocation" 이면 '비효율적인'이 누락(보고 대상).
        수식어는 권리범위·의미를 바꾸므로 빠뜨리면 안 된다.
 4) 누락 외의 중대한 오류도 errors 배열에 기록하라:
    - ★ **원문에 없는 내용의 추가(환각)** — target 에만 있고 source 에 대응이 없는 구/절을
      찾으면 반드시 보고하라. 누락만큼 중대한 오류다.
    - 부재번호 누락/오기, 수치·범위 경계(이상/이하 등) 변경, 지시대상 왜곡,
      사실관계·논리 오역, 미번역(원문 언어 {s}가 target 에 그대로 남음).
    - ★ 원문이 중괄호 안에 target 언어 표기를 직접 제공한 경우, 그 표기를 바꾸면 오류다
      (예: 원문 {{DEVICE AND METHOD…}} 인데 번역문이 APPARATUS…로 바꿈).
    - ★ 단, 순수한 문법·어법 문제(수 일치, 관사, 시제 등)는 errors 가 아니라
      아래 7)의 grammar 배열에만 쓴다. 같은 지적을 두 배열에 중복 기재하지 마라.
 5) ★ 다음은 오류가 아니다(절대 보고하지 마라): 대명사 사용, 전환어, may/can,
    include/comprise, 관사·단복수 스타일, 문형 차이 — 의미가 달라지지 않으면 모두 정상.

 6) ★★ 아래 {prac}의 '정상 변환'은 절대 오류로 보고하지 마라:
    (가) 부재번호의 괄호는 번역문에서 제거하고 번호만 남기는 것이 규칙이다.
         '제4 구역(1204)' → "a fourth zone 1204" → 정상.  '웨이퍼(WF)' → "wafer WF" → 정상.
    (나) 도면 표기를 target 관례로 바꾸는 것(예: '도 12' → "FIG. 12")은 정상.
    (다) 청구항 맨 앞 번호 N은 **그 청구항 자신의 번호**, "of Claim M"이 인용(종속) 대상이다.
         원문 '제M항에 있어서'는 "of Claim M" 에만 대응하므로, 앞의 N이 M과 달라도 오류가 아니다.
         'of Claim M' 의 M이 원문 항 번호와 다를 때만 오류로 보고하라.
    (라) 섹션 제목의 표준 변환(예: 【발명의 내용】 → DISCLOSURE OF THE INVENTION)은 정상.
 7) ★ 위와 **별도로**, target({t}) 자체의 '비문'(문법·어법이 깨진 문장)을 grammar 배열에 기록:
    - 문장 성분 결락, 주술 불일치, 시제·태 파손, 분사·관계절 미부착, 전치사·관사·단복수 오용,
      접속·병렬 붕괴(run-on), 원문 어순을 그대로 옮겨 {t}로 읽히지 않는 문장, 구두점 오류.
    - 각 항목은 **문제 표현을 짧게 인용 → 올바른 표현**으로. 예: "a plurality of unit are → units are (수 일치)".
    - ★ 의미 누락·환각은 여기에 쓰지 마라. 문법이 실제로 깨진 경우만. 관용적 장문은 길다고 비문 아님.

 8) 모든 설명은 한국어로 쓴다. 해당 사항이 없으면 각 배열을 빈 배열로 둔다.

반드시 아래 JSON 형식으로만 응답하라(설명 문장·마크다운 금지). back_translation 은 출력하지 않는다:
{{"results":[{{"index":0,"omissions":["빠진 원문 표현1","..."],"errors":["오류 설명1","..."],"grammar":["비문 지적1","..."]}}]}}"""


def _build_llm_prompt(batch: List[Row], src: str = "korean",
                      tgt: str = "english") -> str:
    """고정 지침(앞) + 요청마다 바뀌는 세그먼트 JSON(뒤)을 합쳐 user 메시지를 만든다."""
    items = []
    for i, r in enumerate(batch):
        items.append({
            "index": i,
            "kind": r.kind,
            "korean": r.korean,
            "english": r.english,
        })
    payload = json.dumps(items, ensure_ascii=False, indent=1)
    return f"{review_instructions(src, tgt)}\n\n[정렬된 세그먼트 JSON]\n{payload}"


# ---------------------------- 공급자(provider) ----------------------------
def _ssl_context():
    """
    macOS 등에서 루트 인증서가 없어 SSL 검증이 실패하는 경우를 대비해
    certifi 인증서 번들을 사용한다(있을 때). 검증은 항상 유지한다.
    """
    import ssl
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return ssl.create_default_context()


_SSL_CTX = None


def _get_ssl_ctx():
    global _SSL_CTX
    if _SSL_CTX is None:
        _SSL_CTX = _ssl_context()
    return _SSL_CTX


# --- 요청 제한(429) 대응: 재시도 + 클라이언트측 속도 제한 -----------------
MAX_RETRIES = 6          # 429/5xx 발생 시 최대 재시도 횟수
_RATE_LOCK = Lock()
_RATE_STATE = {"min_interval": 0.0, "next_at": 0.0}


def _set_rate_limit(rpm: int) -> None:
    """분당 요청 수(RPM) 상한을 설정한다. 0 이하면 제한 없음."""
    with _RATE_LOCK:
        _RATE_STATE["min_interval"] = (60.0 / rpm) if rpm and rpm > 0 else 0.0
        _RATE_STATE["next_at"] = 0.0


def _rate_gate() -> None:
    """설정된 RPM 을 넘지 않도록 요청 직전에 대기한다(스레드 공용)."""
    while True:
        with _RATE_LOCK:
            interval = _RATE_STATE["min_interval"]
            if interval <= 0:
                return
            now = time.monotonic()
            start = max(now, _RATE_STATE["next_at"])
            _RATE_STATE["next_at"] = start + interval
            wait = start - now
        if wait > 0:
            time.sleep(wait)
        return


def _retry_after_seconds(err, body: str) -> Optional[float]:
    """서버가 알려준 재시도 대기 시간을 찾는다(헤더 → 응답 본문 순)."""
    hdr = ""
    try:
        hdr = err.headers.get("Retry-After") or ""
    except Exception:  # noqa: BLE001
        pass
    if hdr.strip().isdigit():
        return float(hdr.strip())
    # Gemini 는 본문 details[].retryDelay 에 "37s" 형태로 담아 보낸다.
    m = re.search(r'"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"', body or "")
    return float(m.group(1)) if m else None


def _post_json(req, *, timeout: int = 180) -> dict:
    """
    JSON POST 를 수행한다. 429(요청 과다)·5xx 는 지수 백오프로 재시도하며,
    서버가 Retry-After / retryDelay 를 주면 그 값을 우선 따른다.
    """
    import urllib.error
    import urllib.request

    last = ""
    for attempt in range(MAX_RETRIES + 1):
        _rate_gate()
        try:
            with urllib.request.urlopen(req, timeout=timeout,
                                        context=_get_ssl_ctx()) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = ""
            try:
                body = e.read().decode("utf-8", "replace")
            except Exception:  # noqa: BLE001
                pass
            if e.code not in (408, 429, 500, 502, 503, 504) or attempt >= MAX_RETRIES:
                if e.code == 429:
                    raise RuntimeError(
                        "요청 한도 초과(429). 잠시 후 다시 시도하거나 "
                        "무료 등급 대신 유료 등급 키를 사용하세요.") from e
                raise RuntimeError(f"HTTP {e.code}: {body[:300]}") from e
            # 지수 백오프(2,4,8… 초) + 지터. 서버 지정 대기 시간이 있으면 그것을 사용.
            delay = _retry_after_seconds(e, body)
            if delay is None:
                delay = min(60.0, 2.0 ** (attempt + 1))
            delay += random.uniform(0, 1.0)
            print(f"    [재시도] HTTP {e.code} — {delay:.1f}초 대기 "
                  f"({attempt + 1}/{MAX_RETRIES})", file=sys.stderr)
            time.sleep(delay)
            last = body
        except (TimeoutError, OSError) as e:
            if attempt >= MAX_RETRIES:
                raise
            time.sleep(min(30.0, 2.0 ** (attempt + 1)) + random.uniform(0, 1.0))
            last = str(e)
    raise RuntimeError(f"재시도 후에도 실패했습니다: {last[:300]}")


# temperature 를 거부한 모델을 기억해 둔다(매 배치마다 실패-재시도하는 낭비 방지).
_NO_TEMPERATURE: set = set()


def _openai_complete(model: str, system: str, user: str, api_key: str) -> str:
    """
    OpenAI Chat Completions 호출(외부 패키지 없이 표준 라이브러리 사용).
    ※ 최신 추론형 모델 일부는 temperature 를 지원하지 않고 기본값(1)만 허용한다.
      그런 모델이면 temperature 를 빼고 자동으로 다시 호출한다.
    """
    import urllib.request

    def _send(with_temp: bool):
        body = {
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "response_format": {"type": "json_object"},
        }
        if with_temp:
            body["temperature"] = 0   # 재현성/일관성 확보(추측성 오탐 억제)
        req = urllib.request.Request(
            "https://api.openai.com/v1/chat/completions",
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json",
                     "Authorization": f"Bearer {api_key}"},
            method="POST",
        )
        return _post_json(req)

    want_temp = model not in _NO_TEMPERATURE
    try:
        data = _send(want_temp)
    except Exception as e:  # noqa: BLE001
        msg = str(e)
        if want_temp and "temperature" in msg:
            _NO_TEMPERATURE.add(model)
            data = _send(False)     # 기본 temperature 로 재시도
        else:
            raise
    return data["choices"][0]["message"]["content"]


def _anthropic_complete(model: str, system: str, user: str, api_key: str) -> str:
    """Anthropic Messages API 호출(표준 라이브러리)."""
    import urllib.request
    body = {
        "model": model,
        "max_tokens": 4096,
        "system": system,
        "messages": [{"role": "user", "content": user}],
    }
    req = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json",
                 "x-api-key": api_key,
                 "anthropic-version": "2023-06-01"},
        method="POST",
    )
    data = _post_json(req)
    return "".join(b.get("text", "") for b in data.get("content", []))


def _gemini_complete(model: str, system: str, user: str, api_key: str) -> str:
    """Google Gemini generateContent 호출(표준 라이브러리)."""
    import urllib.request
    from urllib.parse import quote as _q
    body = {
        "system_instruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": user}]}],
        "generationConfig": {"temperature": 0,
                             "response_mime_type": "application/json"},
    }
    # 키는 URL 쿼리 대신 헤더로 보낸다(서버 로그에 남지 않도록).
    # 신형 모델은 v1beta 에만, 일부 모델은 v1 에만 있는 경우가 있어 순서대로 시도한다.
    last_err: Optional[RuntimeError] = None
    for ver in GEMINI_API_VERSIONS:
        try:
            return _gemini_call(ver, model, body, api_key)
        except RuntimeError as e:
            if "HTTP 404" not in str(e):
                raise
            last_err = e
    # 모든 API 버전에서 404 → 이 키로 실제 사용 가능한 모델을 알려준다.
    try:
        avail = gemini_list_models(api_key)
    except Exception:  # noqa: BLE001
        avail = []
    hint = ("\n  사용 가능한 모델(generateContent 지원):\n    "
            + "\n    ".join(avail)) if avail else ""
    raise RuntimeError(
        f"Gemini 모델 '{model}' 을(를) 어느 API 버전"
        f"({', '.join(GEMINI_API_VERSIONS)})에서도 찾을 수 없습니다."
        f"{hint}\n  서버 응답: {last_err}") from last_err


def _gemini_call(ver: str, model: str, body: dict, api_key: str) -> str:
    """지정한 API 버전으로 generateContent 를 호출한다."""
    import urllib.request
    from urllib.parse import quote as _q
    req = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/{ver}/models/"
        f"{_q(model)}:generateContent",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json",
                 "x-goog-api-key": api_key},
        method="POST",
    )
    data = _post_json(req)
    cands = data.get("candidates") or []
    if not cands:
        raise RuntimeError(f"Gemini 응답에 candidates 가 없습니다: {data}")
    parts = (cands[0].get("content") or {}).get("parts") or []
    return "".join(p.get("text", "") for p in parts)


def _sanitize_api_key(api_key: str) -> str:
    """
    붙여넣기 과정에서 섞여 들어온 문자를 제거하고 키가 유효한지 확인한다.
    HTTP 헤더는 latin-1 만 허용하므로 한글·전각문자·따옴표 등이 섞이면
    'latin-1 codec can't encode' 오류가 난다. 원인을 명확히 알려준다.
    """
    k = (api_key or "").strip()
    # 제로폭 공백·BOM·줄바꿈 등 눈에 보이지 않는 문자 제거
    k = re.sub(r"[​-‏﻿ \s]", "", k)
    # 따옴표로 감싸 붙여넣은 경우, 'Bearer ' 접두어를 함께 복사한 경우
    k = k.strip("'\"")
    if k.lower().startswith("bearer"):
        k = k[6:].strip().strip("'\"")
    if not k:
        raise RuntimeError("API 키가 비어 있습니다.")
    bad = sorted({c for c in k if not (32 <= ord(c) < 127)})
    if bad:
        shown = ", ".join(f"'{c}'(U+{ord(c):04X})" for c in bad[:5])
        raise RuntimeError(
            "API 키에 사용할 수 없는 문자가 섞여 있습니다: " + shown +
            "\n  키를 복사할 때 한글·전각문자·설명 문구가 함께 들어갔는지 "
            "확인하고, 키 문자열만 다시 붙여넣으세요.")
    return k


def gemini_list_models(api_key: str) -> List[str]:
    """
    이 API 키로 generateContent 를 쓸 수 있는 Gemini 모델 목록을 조회한다.
    (모델명 404 가 났을 때 실제 사용 가능한 이름을 알려주기 위해 사용)
    """
    import urllib.request
    out: set = set()
    for ver in GEMINI_API_VERSIONS:
        token = ""
        while True:
            url = (f"https://generativelanguage.googleapis.com/{ver}"
                   f"/models?pageSize=200")
            if token:
                url += f"&pageToken={token}"
            req = urllib.request.Request(
                url, headers={"x-goog-api-key": api_key}, method="GET")
            try:
                data = _post_json(req, timeout=60)
            except Exception:  # noqa: BLE001
                break       # 해당 버전을 못 쓰면 다음 버전으로
            for m in data.get("models") or []:
                if "generateContent" in (m.get("supportedGenerationMethods") or []):
                    out.add((m.get("name") or "").replace("models/", ""))
            token = data.get("nextPageToken") or ""
            if not token:
                break
    return sorted(out)


def _guess_provider_from_key(api_key: str) -> str:
    """키 형식으로 공급자를 추정한다(웹 UI에서 'auto'로 붙여넣은 경우)."""
    k = (api_key or "").strip()
    if k.startswith("sk-ant-"):
        return "anthropic"
    if k.startswith(("sk-", "sess-")):
        return "openai"
    if k.startswith("AIza"):            # Google AI Studio 키 형식
        return "gemini"
    return ""


def env_api_key(provider: str) -> Optional[str]:
    """공급자의 환경변수 키를 읽는다(Gemini 는 GOOGLE_API_KEY 도 허용)."""
    if provider == "gemini":
        return (os.environ.get("GEMINI_API_KEY")
                or os.environ.get("GOOGLE_API_KEY"))
    return os.environ.get(PROVIDER_ENV.get(provider, ""), None)


def tune_for_provider(provider: str, rpm: Optional[int] = None,
                      workers: Optional[int] = None) -> None:
    """
    공급자에 맞게 동시 요청 수와 RPM 상한을 설정한다.
    Gemini 무료 등급의 429(요청 과다)를 예방하기 위한 핵심 장치.
    """
    global MAX_WORKERS
    lim = PROVIDER_LIMITS.get(provider, {"workers": 6, "rpm": 0})
    workers = workers or _LIMIT_OVERRIDE.get("workers")
    if rpm is None:
        rpm = _LIMIT_OVERRIDE.get("rpm")
    MAX_WORKERS = workers if workers else lim["workers"]
    _set_rate_limit(rpm if rpm is not None else lim["rpm"])


# 사용자가 --rpm / --workers 로 지정한 값(없으면 공급자 기본값 사용)
_LIMIT_OVERRIDE: Dict[str, Optional[int]] = {"rpm": None, "workers": None}


def _make_caller(provider: str, model: Optional[str], api_key: str):
    """(이름, 모델, 호출함수) 를 만든다."""
    tune_for_provider(provider)
    api_key = _sanitize_api_key(api_key)
    if model:
        # 모델명도 헤더/URL 에 쓰이므로 눈에 보이지 않는 문자를 제거한다.
        model = re.sub(r"[​-‏﻿\xa0]", "", model).strip()
    if provider == "openai":
        mdl = model or DEFAULT_OPENAI_MODEL
        return ("openai", mdl, lambda s, u: _openai_complete(mdl, s, u, api_key))
    if provider == "anthropic":
        mdl = model or MODEL_ID
        return ("anthropic", mdl, lambda s, u: _anthropic_complete(mdl, s, u, api_key))
    if provider == "gemini":
        mdl = model or DEFAULT_GEMINI_MODEL
        return ("gemini", mdl, lambda s, u: _gemini_complete(mdl, s, u, api_key))
    return None


def resolve_provider(provider: str, model: Optional[str],
                     api_key: Optional[str] = None):
    """
    사용할 공급자/모델/호출함수를 결정한다.
    provider: 'auto' | 'openai' | 'anthropic' | 'gemini'
    api_key : 직접 전달된 키(웹 UI 입력 등). 없으면 환경변수를 사용한다.
              ※ 전달된 키는 메모리에만 두고 디스크·로그에 남기지 않는다.
    반환: (이름, 모델, 호출함수) 또는 None(사용 불가)
    """
    api_key = (api_key or "").strip()
    if api_key:
        if provider == "auto":
            provider = _guess_provider_from_key(api_key) or "openai"
        return _make_caller(provider, model, api_key)

    if provider == "auto":
        # 환경변수에 키가 있는 공급자를 우선순위대로 선택
        provider = next((p for p in PROVIDERS if env_api_key(p)), "")
    key = env_api_key(provider) if provider else None
    if provider and key:
        return _make_caller(provider, model, key)
    return None


def llm_review(rows: List[Row], complete, label: str,
               src: str = "korean", tgt: str = "english") -> int:
    """
    LLM으로 역번역·의미 대조 검수하여 각 Row.comment 를 갱신한다.
    배치를 병렬 처리하여 속도를 높인다. 반환: 누락이 발견된 행 수.
    """
    from concurrent.futures import ThreadPoolExecutor, as_completed

    # 섹션 제목(【...】)은 지침 N의 고정 변환표가 있고 규칙 단계에서 이미 검증하므로
    # LLM 검수 대상에서 제외한다(고정 매핑을 '오류'로 오판하는 것을 방지).
    targets = [r for r in rows
               if r.korean.strip() and r.english.strip()
               and not r.english.startswith("(대응 영문")
               and r.kind != "section"
               and not SECTION_RE.search(r.korean)]
    batches = [targets[i:i + BATCH_SIZE] for i in range(0, len(targets), BATCH_SIZE)]
    done = 0
    omitted_rows = 0
    _sys = qa_system_prompt(src, tgt)

    def work(batch):
        text = complete(_sys, _build_llm_prompt(batch, src, tgt))
        return batch, _extract_json(text)

    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        futs = {ex.submit(work, b): b for b in batches}
        for fut in as_completed(futs):
            batch = futs[fut]
            try:
                batch, data = fut.result()
                for item in data.get("results", []):
                    idx = item.get("index")
                    if not isinstance(idx, int) or idx >= len(batch):
                        continue
                    r = batch[idx]
                    # 1단계 결과는 Row 에 저장만 하고, 2단계 검증 후 최종 합성한다.
                    r.omissions = [str(x).strip() for x in (item.get("omissions") or [])
                                   if str(x).strip()]
                    r.errors = [str(x).strip() for x in (item.get("errors") or [])
                                if str(x).strip()]
                    r.grammar = [str(x).strip() for x in (item.get("grammar") or [])
                                 if str(x).strip()]
                    r.back_translation = (item.get("back_translation") or "").strip()
                    if r.omissions:
                        omitted_rows += 1
            except Exception as e:  # noqa: BLE001
                for r in batch:
                    extra = f"[검수 오류] LLM 검수 실패: {e}"
                    r.comment = (r.comment + "\n" + extra).strip() if r.comment else extra
            done += 1
            print(f"  {label} 검수 진행: {done}/{len(batches)} 배치", file=sys.stderr)
    return omitted_rows


def verify_system_prompt(src: str = "korean", tgt: str = "english") -> str:
    return (
        f"당신은 {lang_ko(src)}→{lang_ko(tgt)} 특허번역 대조 검증자다. 주어진 '누락 후보'가 "
        f"번역문({lang_ko(tgt)})에 실제로 없는지만 냉정하게 판정한다. "
        "동의어·환언·어순 변경으로 표현되어 있으면 '존재함'이다. 반드시 유효한 JSON만 출력한다."
    )


def _build_verify_prompt(r: Row, src: str = "korean", tgt: str = "english") -> str:
    s, t = lang_ko(src), lang_ko(tgt)
    cands = json.dumps(r.omissions, ensure_ascii=False)
    return f"""아래는 특허명세서의 원문({s})과 그 번역문({t}), 그리고 '원문에 있는데 번역문에서
누락되었다'고 1차 검수에서 주장된 후보 표현들이다.

각 후보에 대해 그 **의미가 번역문({t})에 존재하는지** 판정하라.
 - 동의어, 환언, 어순 변경(전치수식 ↔ 후치수식), 품사 변화, 능동/수동 변화,
   조사·관사 차이로 표현되어 있으면 → "present"(존재함, 누락 아님)
 - 번역문 어디에도 그 개념이 없을 때만 → "missing"(진짜 누락)
 - present 로 판정하면 번역문에서 대응되는 부분을 evidence 에 그대로 인용하라.

★ 가장 중요한 판정 규칙(수식어 검사):
 후보에 형용사·부사 등 **수식어**가 포함되어 있으면, 핵심 명사뿐 아니라
 **그 수식어까지** 번역문에 있는지 반드시 따로 확인하라.
 핵심 명사만 옮겨지고 수식어가 빠졌다면 그것은 "missing" 이다.
   예) 후보 '비효율적인 자원 배분' vs 번역문 "due to resource allocation"
       → '자원 배분'은 있으나 '비효율적인'(inefficient)이 없다 → **missing**
 즉, evidence 를 인용할 수 있더라도 그 evidence 에 수식어가 빠져 있으면 missing 이다.

 - 어순·환언 때문에 달라 보이는 경우에만 present 로 판정하고,
   개념이나 수식어가 실제로 빠진 경우에는 반드시 missing 으로 판정하라.

[원문({s})]
{r.korean}

[번역문({t})]
{r.english}

[누락 후보]
{cands}

반드시 아래 JSON 형식으로만 응답하라:
{{"results":[{{"candidate":"후보 그대로","status":"present","evidence":"..."}}]}}
"""


def _norm_ko(s: str) -> str:
    """비교용 정규화: 공백/문장부호 제거."""
    return re.sub(r"[\s\.,;:'\"()\[\]{}·…]+", "", str(s))


def _filter_by_verdicts(candidates: List[str], results: List[dict]) -> List[str]:
    """
    검증 응답(results)을 후보(candidates)에 느슨하게(퍼지) 매칭하여
    'present'로 판정된 것만 제거한다.
    ★ 매칭되는 판정을 찾지 못한 후보는 '보수적으로 유지'한다
      (검증 실패 때문에 진짜 누락이 조용히 사라지는 것을 방지).
    """
    import difflib
    kept = []
    for c in candidates:
        cn = _norm_ko(c)
        verdict = None
        best = 0.0
        for it in results:
            rn = _norm_ko(it.get("candidate", ""))
            if not rn:
                continue
            if rn == cn or rn in cn or cn in rn:
                score = 1.0
            else:
                score = difflib.SequenceMatcher(None, cn, rn).ratio()
            if score > best:
                best, verdict = score, str(it.get("status", "")).lower()
        # 충분히 유사한 판정이 있고 그것이 present 이면 제거, 그 외에는 유지
        if best >= 0.6 and verdict == "present":
            continue
        kept.append(c)
    return kept


def verify_omissions(rows: List[Row], complete, label: str,
                     src: str = "korean", tgt: str = "english") -> int:
    """
    2단계 검증: 1차에서 주장된 누락 후보를 행 단위로 재확인하여
    실제로 영문에 없는 것만 남긴다(오탐 제거). 반환: 검증 후 남은 누락 행 수.
    """
    from concurrent.futures import ThreadPoolExecutor, as_completed

    targets = [r for r in rows if r.omissions]
    if not targets:
        return 0
    done = 0

    _vsys = verify_system_prompt(src, tgt)

    def work(r):
        return r, _extract_json(complete(_vsys, _build_verify_prompt(r, src, tgt)))

    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        futs = {ex.submit(work, r): r for r in targets}
        for fut in as_completed(futs):
            try:
                r, data = fut.result()
                results = data.get("results") or []
                if results:
                    r.omissions = _filter_by_verdicts(r.omissions, results)
            except Exception:  # noqa: BLE001
                pass  # 검증 실패 시 1차 결과를 그대로 유지
            done += 1
            print(f"  {label} 누락 검증: {done}/{len(targets)} 행", file=sys.stderr)
    return sum(1 for r in rows if r.omissions)


def render_comments(rows: List[Row]) -> None:
    """
    검수 결과를 두 갈래로 나누어 최종 코멘트를 합성한다.
      · r.comment          → C열 '1차 오류'  (단락번호·누락·부재번호·수치·환각 등)
      · r.comment_grammar  → D열 '비문 오류' (영문 자체의 문법·어법 파손)
    규칙 단계에서 누적된 r.comment 문자열은 [비문] 태그 줄만 D열로 옮긴다.
    """
    for r in rows:
        # 규칙 단계 누적분을 태그 기준으로 분리
        primary, gram = [], []
        for line in (r.comment or "").split("\n"):
            if not line.strip():
                continue
            (gram if line.lstrip().startswith(_GRAMMAR_TAG) else primary).append(line)

        # --- C열: 1차 오류 ---
        if r.omissions:
            primary.append("[누락된 내용] " + " / ".join(r.omissions))
        for e in r.errors:
            primary.append(f"[오류] {e}")

        # --- D열: 비문 ---
        for g in r.grammar:
            gram.append(f"{_GRAMMAR_TAG} {g}")

        # 역번역은 지적 사항이 있을 때만 '근거'로 C열에 첨부(정상 행은 깨끗하게 유지)
        if r.back_translation and (primary or gram):
            primary.append(f"[역번역] {r.back_translation}")

        r.comment = "\n".join(primary)
        r.comment_grammar = "\n".join(gram)


def _extract_json(text: str) -> Dict[str, Any]:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\n?", "", text)
        text = re.sub(r"\n?```$", "", text)
    try:
        return json.loads(text)
    except Exception:
        m = re.search(r"\{.*\}", text, re.S)
        if m:
            try:
                return json.loads(m.group(0))
            except Exception:
                pass
    return {"results": []}


# ======================================================================
# 6. 스프레드시트 출력
# ======================================================================
def write_xlsx(rows: List[Row], out_path: str, offline: bool,
               engine: str = "-") -> None:
    from openpyxl import Workbook
    from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = "번역 검수"

    headers = ["원문 (국문)", "AI 영문 번역",
               "1차 오류 (단락번호·누락·부재번호·수치 등)", "비문 오류 (문법·어법)"]
    header_fill = PatternFill("solid", fgColor="1F4E79")
    header_font = Font(color="FFFFFF", bold=True, size=11, name="맑은 고딕")
    thin = Side(style="thin", color="BFBFBF")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    wrap_top = Alignment(wrap_text=True, vertical="top")
    err_fill = PatternFill("solid", fgColor="FCE4E4")
    ok_fill = PatternFill("solid", fgColor="E8F3E8")

    for c, h in enumerate(headers, 1):
        cell = ws.cell(row=1, column=c, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(wrap_text=True, vertical="center",
                                   horizontal="center")
        cell.border = border

    warn_fill = PatternFill("solid", fgColor="FFF4E0")   # 비문(D열) 강조색

    r_idx = 2
    for row in rows:
        comment = (row.comment or "").strip() or "이상 없음"
        gram = (row.comment_grammar or "").strip() or "이상 없음"
        ws.cell(row=r_idx, column=1, value=row.korean)
        ws.cell(row=r_idx, column=2, value=row.english)
        ccell = ws.cell(row=r_idx, column=3, value=comment)
        dcell = ws.cell(row=r_idx, column=4, value=gram)
        for c in range(1, 5):
            cell = ws.cell(row=r_idx, column=c)
            cell.alignment = wrap_top
            cell.border = border
            cell.font = Font(name="맑은 고딕", size=10)
        ccell.fill = err_fill if comment != "이상 없음" else ok_fill
        dcell.fill = warn_fill if gram != "이상 없음" else ok_fill
        r_idx += 1

    ws.column_dimensions[get_column_letter(1)].width = 44
    ws.column_dimensions[get_column_letter(2)].width = 44
    ws.column_dimensions[get_column_letter(3)].width = 54
    ws.column_dimensions[get_column_letter(4)].width = 44
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:D{r_idx - 1}"

    # 안내 시트
    info = wb.create_sheet("검수 안내")
    notes = [
        "특허 번역 품질 검수 결과",
        "",
        f"모드: {'오프라인(규칙 기반) 점검만 수행' if offline else 'LLM 심층 검수(역번역·단어 단위 누락 대조) + 규칙 기반 점검'}",
        f"엔진: {engine}",
        f"총 세그먼트 수: {len(rows)}",
        f"1차 오류 세그먼트 수: {sum(1 for r in rows if (r.comment or '').strip())}",
        f"비문 오류 세그먼트 수: {sum(1 for r in rows if (r.comment_grammar or '').strip())}",
        "",
        "열 설명:",
        "  A열 — 원문(국문): 세그먼트(단락/청구항/섹션/문장) 단위 원문.",
        "  B열 — AI 영문 번역: 원문에 정렬된 영문 번역.",
        "  C열 — 1차 오류: 단락번호 불일치/누락/추가, 내용 누락, 환각, 부재번호,",
        "        수치·범위, 미번역 한국어, 원문 제공 영문 불일치 등 (근거 역번역 포함).",
        "  D열 — 비문 오류: 영문 자체의 문법·어법 파손 — 주술 불일치, 성분 결락,",
        "        관사·전치사·단복수 오용, 구두점 오류, 한국어 어순 잔존 등.",
        "",
        "검수 기준: 함께 제공된 translation_prompt.docx 지침 전체 및",
        "MPEP 606(발명의 명칭)/608.01(b)(요약서) 등 미국 특허 실무.",
        "",
        "주의: 자동 검수는 보조 도구이며, 최종 판단은 담당 특허 변호사가 확인해야 합니다.",
    ]
    for i, line in enumerate(notes, 1):
        c = info.cell(row=i, column=1, value=line)
        if i == 1:
            c.font = Font(bold=True, size=13)
    info.column_dimensions["A"].width = 90

    wb.save(out_path)


# ======================================================================
# 7. 파일 선택(대화형) 및 메인
# ======================================================================
def _pick_files_interactive(base: str):
    cands = [f for f in os.listdir(base)
             if f.lower().endswith((".docx", ".txt"))
             and f != "translation_prompt.docx"]
    print("현재 폴더의 후보 파일:", file=sys.stderr)
    for i, f in enumerate(cands):
        print(f"  [{i}] {f}", file=sys.stderr)
    if len(cands) < 2:
        return None, None
    try:
        ki = int(input("원문(국문) 파일 번호: "))
        ei = int(input("AI 영문 번역 파일 번호: "))
        return os.path.join(base, cands[ki]), os.path.join(base, cands[ei])
    except Exception:
        return None, None


def check_source_provided_english(rows: List[Row]) -> int:
    """
    ★ 원문이 영문 표기를 직접 제공한 경우(주로 발명의 명칭의 { } 안), 그 영문은
      '번역 대상'이 아니라 '그대로 사용해야 할 확정 표현'이다(지침 A4).
      번역문이 이를 임의로 바꾸면(예: DEVICE → APPARATUS) 지적하고,
      해당 용어가 문서 전체에서 쓰였는지(용어 일관성 A3)도 함께 확인한다.
    """
    STOP = {"AND", "OR", "FOR", "THE", "A", "AN", "OF", "IN", "ON", "TO",
            "WITH", "BY", "THEREOF", "USING", "SAME"}
    all_en = " ".join((r.english or "") for r in rows).upper()
    flagged = 0
    for r in rows:
        m = re.search(r"[{｛]([^}｝]*)[}｝]", r.korean or "")
        if not m:
            continue
        src = m.group(1).strip()
        # 영문만 제공된 경우만 대상(한글이 섞이면 부제 등이므로 제외)
        if not src or re.search(r"[가-힣]", src) or not re.search(r"[A-Za-z]", src):
            continue
        src_words = [w for w in re.findall(r"[A-Za-z][A-Za-z\-]+", src.upper())
                     if w not in STOP and len(w) > 2]
        if not src_words:
            continue
        tgt = (r.english or "").upper()
        missing = [w for w in dict.fromkeys(src_words) if w not in tgt]
        if not missing:
            continue
        never = [w for w in missing if w not in all_en]
        note = (f"[원문 제공 영문 불일치] 원문이 영문 표기를 직접 제공했습니다: "
                f"'{src}'. 그러나 번역문은 " + ", ".join(missing) +
                " 을(를) 그대로 사용하지 않았습니다 — 원문이 영어로 제시한 표현은 "
                "변경 없이 사용해야 합니다(A4).")
        if never:
            note += (" 또한 " + ", ".join(never) +
                     " 은(는) 번역문 전체에서 한 번도 사용되지 않아 용어 일관성(A3)에도 어긋납니다.")
        r.comment = (r.comment + "\n" + note).strip() if r.comment else note
        flagged += 1
    return flagged


# ======================================================================
# 8-B. 원스톱 파이프라인
#   무형식 국문(.docx) → [국문 단락번호 삽입] → [영문 번역] → [영문 서식]
#        → 영문 .docx 다운로드 → [독립 역번역 QA] → 오류 스프레드시트
#
#   · 국문 단락번호: '국문 단락번호 입력(VBA)' 로직을 파이썬으로 재현
#   · 영문 서식    : '영문 포멧팅(VBA)' 로직을 python-docx 로 재현(근사)
#   · ★ 번역과 역번역(QA)은 서로 '독립된 무상태(stateless) 호출'로 수행한다.
#     번역을 수행한 문맥이 QA 판정에 남지 않도록, QA 는 오직 '최종 국문/영문
#     텍스트'만 입력으로 받는 별도의 요청으로 진행한다(자기 번역을 눈감아주는
#     편향 방지).
# ======================================================================
_MARK_RE = re.compile(r"【\s*([^】]*?)\s*】")
# 단락번호로 이미 시작하는 줄 판별: [0001] 또는 【0001】 (반각/전각 대괄호 모두)
_ALREADY_NUM_RE = re.compile(r"\s*[\[【]\s*\d{3,4}\s*[\]】]")


def _norm_marker(inner: str) -> str:
    return re.sub(r"\s+", "", inner)


def korean_is_already_numbered(paragraphs: List[str]) -> bool:
    """
    ★ 서식이 이미 있으면 적용하지 않기 위한 판별.
    【기술분야】~【청구범위】 범위의 본문(소제목 제외) 중 상당수가 이미 단락번호로
    시작하면 '이미 번호가 매겨진 문서'로 보고 True 를 반환한다.
    """
    start = end = False
    body = numbered = 0
    for raw in paragraphs:
        clean = re.sub(r"[\r\n\t\x0b\x0c\x0e\xa0　​]", "", raw).strip()
        markers = {_norm_marker(m) for m in _MARK_RE.findall(clean)}
        if _marker_is(markers, "TECHNICAL FIELD"):
            start = True
        if _marker_is(markers, "WE CLAIM"):
            end = True
        if not start or end or not clean or _marker_is(markers, "TECHNICAL FIELD"):
            continue
        if clean.startswith("【") and clean.endswith("】"):
            continue                                   # 소제목 제외
        body += 1
        if _ALREADY_NUM_RE.match(raw):
            numbered += 1
    # 본문의 30% 이상이 이미 번호를 달고 있으면 '이미 번호 있음'으로 간주
    return body > 0 and (numbered / body) >= 0.30


def renumber_korean_paragraphs(paragraphs: List[str]):
    """
    '국문 단락번호 입력(VBA)' 재현: 무형식 국문에 [0001] 4자리 단락번호를 삽입한다.
      - 번호 범위: 【기술분야】 다음 ~ 【청구범위】 이전
      - 소제목(【...】)·경계 제목 자체는 번호 제외
      - 【부호의 설명】: 첫 줄에만 1회 번호(이후 줄은 생략)
      - 수식('[' 또는 '<'로 시작 + '수식' 포함): 시작줄만 번호, '.'로 끝나는 줄까지 스킵
      - 이미 [####]/【####】 로 시작하는 줄은 다시 번호를 붙이지 않음
      ★ 문서에 이미 단락번호가 있으면(서식 존재) 아예 손대지 않고 원본을 그대로 반환한다.
      ※ VBA는 '【기술분야】' 를 정확 일치로 찾지만, 실제 파일은 '【기술 분야】'처럼
        공백이 섞일 수 있어 마커 내부 공백을 제거하고 비교한다(강건성).
    반환: (문단 리스트, 마지막 부여 번호, 이미_번호있음_여부)
    """
    if korean_is_already_numbered(paragraphs):
        return list(paragraphs), 0, True

    out: List[str] = []
    para_num = 1
    start = end = ref_mode = formula_mode = ref_numbered = False
    for raw in paragraphs:
        clean = re.sub(r"[\r\n\t\x0b\x0c\x0e\xa0　​]", "", raw).strip()
        markers = {_norm_marker(m) for m in _MARK_RE.findall(clean)}
        if _marker_is(markers, "TECHNICAL FIELD"):
            start = True
        if _marker_is(markers, "WE CLAIM"):
            end = True
        if _marker_is(markers, "EXPLANATION OF CODES"):
            ref_mode = True

        def numbered(text):
            nonlocal para_num
            if _ALREADY_NUM_RE.match(text):
                return text
            t = f"[{para_num:04d}] " + text.lstrip()
            para_num += 1
            return t

        if start and not end and not _marker_is(markers, "TECHNICAL FIELD") and clean:
            is_subheading = clean.startswith("【") and clean.endswith("】")
            if is_subheading:
                pass                                   # 소제목 제외
            elif ref_mode:
                if not ref_numbered:
                    raw = numbered(raw)
                    ref_numbered = True                # 첫 줄만 번호
            elif clean[:1] in "[<" and "수식" in clean:
                raw = numbered(raw)
                formula_mode = True                    # 수식 시작
            elif formula_mode:
                if clean.endswith("."):
                    formula_mode = False               # 수식 끝 → 이 줄은 번호
                    raw = numbered(raw)
                # '.'로 안 끝나면 수식 계속 → 번호 없이 스킵
            else:
                raw = numbered(raw)                    # 일반 본문
        out.append(raw)
    return out, para_num - 1, False


# ---------------------- 번역(역번역 QA와 독립) ----------------------
TRANSLATE_BATCH = 8


def translate_system_prompt(src: str, tgt: str) -> str:
    role = ("a first-class US patent attorney" if tgt == "english"
            else f"a first-class patent translation specialist for {lang_en(tgt)}")
    return (f"You are {role} specializing in translating {lang_en(src)} patent "
            f"specifications into {lang_en(tgt)}. Produce a faithful, literal (직역) "
            "translation using standard patent drafting conventions. Output valid JSON only.")


def _build_translate_prompt(batch: List[dict], src: str, tgt: str) -> str:
    payload = json.dumps(batch, ensure_ascii=False, indent=1)
    s, t = lang_en(src), lang_en(tgt)
    # 번역 대상이 영어일 때만 미국 특허 실무 지침(GUIDELINES)을 주입한다.
    if tgt == "english":
        conventions = ("아래 미국 특허 실무 지침을 엄격히 따르라.\n\n" + GUIDELINES + "\n\n"
                       "[추가 규칙]\n"
                       " · 【섹션명】 은 위 지침의 표준 영문 제목으로 변환하라"
                       "(예: 【기술분야】→TECHNICAL FIELD). 최종문에서 【 】 괄호는 제거한다.")
    else:
        conventions = (f"{t} 특허명세서의 표준 문체·용어·섹션 제목 관례를 따르라. "
                       f"섹션 제목(【...】 등)은 {t}의 표준 특허 섹션 제목으로 옮기고, "
                       "원문의 대괄호 기호는 최종문에서 제거한다.")
    return f"""각 세그먼트의 원문(source, {s})을 {t}(으)로 '직역'하라.

{conventions}

[공통 규칙]
 · 각 세그먼트를 독립적으로 번역하되, 문서 전체에서 용어를 일관되게 사용하라.
 · 단락번호 [xxxx] 는 그대로 유지하고 그 뒤 공백 1개 후 번역문을 시작하라.
 · 어떤 내용도 생략·추가하지 마라(직역, 의역 금지).
 · 원문 세그먼트가 이미 {t}(으)로 되어 있으면 그대로 반환하라.

반드시 아래 JSON 형식으로만 응답하라(설명 금지):
{{"results":[{{"index":0,"target":"..."}}]}}

[번역할 세그먼트]
{payload}"""


def translate_document(paragraphs: List[str], src: str, tgt: str,
                       complete, log=None) -> List[str]:
    """
    번호가 매겨진 원문(src) 문단들을 target(tgt) 언어로 번역한다.
    ★ 역번역 QA와 완전히 별개의 호출(무상태)이다.
    반환: 입력과 1:1 대응하는 번역문 문단 리스트(빈 줄은 빈 문자열).
    """
    from concurrent.futures import ThreadPoolExecutor, as_completed
    def _log(m):
        (log or (lambda x: print(x, file=sys.stderr)))(m)

    idxs = [i for i, p in enumerate(paragraphs) if p.strip()]
    english = [""] * len(paragraphs)
    batches = [idxs[i:i + TRANSLATE_BATCH] for i in range(0, len(idxs), TRANSLATE_BATCH)]
    _sys = translate_system_prompt(src, tgt)

    def work(group):
        batch = [{"index": j, "source": paragraphs[j]} for j in group]
        data = _extract_json(complete(_sys, _build_translate_prompt(batch, src, tgt)))
        return group, data

    done = 0
    errors: List[str] = []
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        futs = {ex.submit(work, g): g for g in batches}
        for fut in as_completed(futs):
            group = futs[fut]
            try:
                group, data = fut.result()
                pos = {j: k for k, j in enumerate(group)}
                for item in data.get("results", []):
                    j = item.get("index")
                    if j in pos:
                        english[j] = (item.get("target")
                                      or item.get("english") or "").strip()
            except Exception as e:  # noqa: BLE001
                errors.append(str(e))
                _log(f"  [번역 오류] {e}")
            done += 1
            _log(f"  번역 진행: {done}/{len(batches)} 배치")

    # 모든 배치가 실패했다면 번역이 전혀 이루어지지 않은 것이다.
    # 이때 원문을 그대로 반환하면 '번역된 것처럼 보이는 원문'이 만들어져
    # 실패를 알아차릴 수 없으므로, 원인을 그대로 올려보낸다.
    if batches and len(errors) == len(batches):
        raise RuntimeError(
            f"번역이 전혀 수행되지 않았습니다({len(errors)}개 배치 모두 실패). "
            f"원인: {errors[0]}")

    # 일부만 실패한 경우에는 내용 누락을 막기 위해 원문을 유지하되,
    # 몇 개 문단이 번역되지 않았는지 반드시 알린다.
    kept = 0
    for i in idxs:
        if not english[i]:
            english[i] = paragraphs[i]
            kept += 1
    if kept:
        _log(f"  ⚠ 경고: {kept}개 문단이 번역되지 않아 원문을 그대로 두었습니다.")
    return english


def run_qa(kr_path: str, en_path: str, out_path: str,
           use_llm: bool = False, provider: str = "auto",
           model: Optional[str] = None, log=None,
           api_key: Optional[str] = None,
           source_lang: str = "korean", target_lang: str = "english") -> Dict[str, Any]:
    """
    검수 파이프라인 전체를 실행하고 out_path 에 xlsx 를 생성한다.
    CLI 와 웹 서버가 공통으로 사용한다. 반환: 요약 정보(dict).
    """
    def _log(msg):
        (log or (lambda m: print(m, file=sys.stderr)))(msg)

    kr_lines = read_any(kr_path)
    en_lines = read_any(en_path)
    rows = build_rows(kr_lines, en_lines)
    _log(f"정렬된 세그먼트: {len(rows)}개")

    # 규칙 기반 점검은 국문→영문 전용으로 튜닝되어 있으므로(미번역=한글 잔존,
    # 부재번호·수치범위=국문 패턴, 비문=영문 문법) 해당 언어쌍에서만 수행한다.
    # 그 외 언어쌍은 일반화된 LLM 검수가 담당한다.
    ko_en = (source_lang == "korean" and target_lang == "english")
    if ko_en:
        current_section = ""
        for r in rows:
            sec = _section_context(r.korean)
            if sec:
                current_section = sec
            pre = "\n".join(rule_based_checks(r, ctx=current_section)
                            + grammar_checks(r, ctx=current_section))
            if pre:
                r.comment = (r.comment + "\n" + pre).strip() if r.comment else pre

        # 원문이 { } 로 직접 제공한 영문 표기 준수 확인(A4/A3)
        srceng = check_source_provided_english(rows)
        if srceng:
            _log(f"원문 제공 영문 불일치: {srceng}건")

    offline = True
    engine = "-"
    omit1 = omit2 = 0
    if use_llm:
        picked = resolve_provider(provider, model, api_key)
        if picked is None:
            _log("안내: 사용 가능한 API 키가 없어 규칙 검사만 수행합니다. "
                 "(웹 UI에서 키를 입력하거나 OPENAI_API_KEY / ANTHROPIC_API_KEY / "
                 "GEMINI_API_KEY 설정)")
        else:
            name, mdl, complete = picked
            engine = f"{name}/{mdl}"
            _log(f"LLM 심층 검수 시작 ({engine}, {lang_ko(source_lang)}→{lang_ko(target_lang)}) "
                 "— 역번역 및 단어 단위 누락 대조...")
            omit1 = llm_review(rows, complete, name, source_lang, target_lang)
            _log(f"1차 누락 후보 발견 행: {omit1}건")
            omit2 = verify_omissions(rows, complete, name, source_lang, target_lang)
            _log(f"2차 검증 통과(실제 누락) 행: {omit2}건 (오탐 {max(omit1 - omit2, 0)}건 제거)")
            offline = False
    render_comments(rows)

    write_xlsx(rows, out_path, offline, engine)
    prim = sum(1 for r in rows if (r.comment or "").strip())
    gram = sum(1 for r in rows if (r.comment_grammar or "").strip())
    issues = sum(1 for r in rows
                 if (r.comment or "").strip() or (r.comment_grammar or "").strip())
    _log(f"완료: {out_path} — 세그먼트 {len(rows)}개 중 "
         f"1차 오류 {prim}개 · 비문 오류 {gram}개")
    return {"segments": len(rows), "issues": issues, "primary": prim,
            "grammar": gram, "engine": engine,
            "offline": offline, "omissions": omit2, "out_path": out_path}


# ---------------------- 영문 서식(python-docx 재현) ----------------------
_HEADINGS = [
    "DESCRIPTION", "TITLE OF THE INVENTION", "CROSS-REFERENCE TO RELATED APPLICATION",
    "TECHNICAL FIELD", "BACKGROUND", "PRIOR ART DOCUMENT", "DISCLOSURE OF THE INVENTION",
    "PROBLEMS TO BE SOLVED BY THE INVENTION", "MEANS FOR SOLVING THE PROBLEMS", "SUMMARY",
    "BRIEF DESCRIPTION OF THE DRAWINGS", "DETAILED DESCRIPTION", "EFFECT OF THE INVENTION",
    "EXPLANATION OF CODES", "WE CLAIM", "CLAIMS", "ABSTRACT",
]
_HEADING_SET = {h.upper() for h in _HEADINGS}
_PAGEBREAK_HEADINGS = {"WE CLAIM", "CLAIMS", "ABSTRACT"}
_NOBLANK_HEADINGS = {"DESCRIPTION", "TITLE OF THE INVENTION"}
_ABBR = ["FIG.", "FIGS.", "e.g.", "i.e.", "et al.", "No.", "approx.", "vs.",
         "U.S.", "Inc.", "Corp.", "Ltd.", "Co.", "al."]
_FIG_RE = re.compile(r"FIGS?\.\s*[0-9A-Za-z]+")


def _double_space_sentences(text: str) -> str:
    """문장 사이(마침표+공백)를 2칸으로. 단, 약어(FIG. 등) 뒤는 1칸 유지(VBA #2)."""
    text = re.sub(r"\.\s{2,}", ". ", text)          # 먼저 1칸으로 정규화
    text = text.replace(". ", ".  ")                # 전부 2칸
    for ab in _ABBR:                                # 약어는 다시 1칸
        text = text.replace(ab + "  ", ab + " ")
    return text


def _norm_head(text: str) -> str:
    return re.sub(r"\s+", " ",
                  re.sub(r"[\r\n\t]", "", text)).strip().upper()


def build_formatted_english_docx(en_paras: List[str], out_path: str) -> None:
    """'영문 포멧팅(VBA)' 을 python-docx 로 재현한다(근사).
    SEQ 필드·정밀 페이지나눔 등 워드 전용 기능은 근사 처리한다([0001]은 평문 유지)."""
    from docx import Document
    from docx.shared import Pt, Cm
    from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
    from docx.enum.section import WD_SECTION
    from docx.oxml.ns import qn
    from docx.oxml import OxmlElement

    doc = Document()
    # (1) 여백
    sec = doc.sections[0]
    sec.top_margin = Cm(4.0); sec.bottom_margin = Cm(4.0)
    sec.left_margin = Cm(2.8); sec.right_margin = Cm(2.8)
    # (4) 기본 폰트
    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"; normal.font.size = Pt(11)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), "Calibri")

    paras = [p for p in en_paras if p is not None]
    # 청구항 구간(서식 차등용)
    upper = [_norm_head(p) for p in paras]
    claim_start = next((i for i, u in enumerate(upper) if u in ("WE CLAIM", "CLAIMS")), None)
    abstract_at = next((i for i, u in enumerate(upper) if u == "ABSTRACT"), None)

    def add_body_runs(par, text, in_claims):
        """FIG. x 를 굵게 하여 런 단위로 텍스트를 넣는다."""
        pos = 0
        for m in _FIG_RE.finditer(text):
            if m.start() > pos:
                par.add_run(text[pos:m.start()])
            par.add_run(m.group(0)).bold = True     # (6) FIG. x 굵게
            pos = m.end()
        if pos < len(text):
            par.add_run(text[pos:])

    prev_norm = ""
    for i, raw in enumerate(paras):
        text = raw.rstrip("\n")
        if not text.strip():
            doc.add_paragraph("")
            prev_norm = ""
            continue
        u = _norm_head(text)
        is_heading = u in _HEADING_SET
        in_claims = (claim_start is not None and i > claim_start
                     and (abstract_at is None or i < abstract_at))

        if is_heading:
            # (5) 소제목 위 빈 줄 (일부 예외)
            need_blank = u not in _NOBLANK_HEADINGS and u not in _PAGEBREAK_HEADINGS
            if u == "PROBLEMS TO BE SOLVED BY THE INVENTION" and prev_norm == "DISCLOSURE OF THE INVENTION":
                need_blank = False
            if need_blank and prev_norm:
                doc.add_paragraph("")
            p = doc.add_paragraph()
            run = p.add_run(u)                       # 대문자
            run.bold = True; run.font.size = Pt(12)
            pf = p.paragraph_format
            pf.first_line_indent = Cm(0); pf.left_indent = Cm(0)
            pf.alignment = (WD_ALIGN_PARAGRAPH.CENTER if u == "DESCRIPTION"
                            else WD_ALIGN_PARAGRAPH.LEFT)
            if u in _PAGEBREAK_HEADINGS:             # 페이지 나누기
                pf.page_break_before = True
        else:
            # (2) 문장 사이 2칸 (청구항 이전 본문에만; VBA 기준)
            body = _double_space_sentences(text) if (claim_start is None or i < claim_start) else text
            p = doc.add_paragraph()
            add_body_runs(p, body, in_claims)
            pf = p.paragraph_format
            pf.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            pf.line_spacing_rule = WD_LINE_SPACING.DOUBLE
            pf.first_line_indent = Cm(1.27)
            pf.left_indent = Cm(0)
            pf.space_before = Pt(0)
            pf.space_after = Pt(8) if in_claims else Pt(0)   # (7) 청구항 뒤 8pt
            # 발명의 명칭(제목) 줄: 대문자·굵게·가운데
            if prev_norm == "TITLE OF THE INVENTION":
                for rn in p.runs:
                    rn.bold = True; rn.font.size = Pt(12)
                    rn.text = rn.text.upper()
                pf.alignment = WD_ALIGN_PARAGRAPH.CENTER
                pf.first_line_indent = Cm(0)
        # 폰트 통일
        for rn in p.runs:
            rn.font.name = "Calibri"
            if rn.font.size is None:
                rn.font.size = Pt(11)
        prev_norm = u if is_heading else ("TITLE_NEXT_DONE" if prev_norm == "TITLE OF THE INVENTION" else "")

    # (9) 하단 중앙 페이지 번호
    footer = doc.sections[0].footer
    fp = footer.paragraphs[0] if footer.paragraphs else footer.add_paragraph()
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = fp.add_run()
    for tag, attrs in (("w:fldChar", {"w:fldCharType": "begin"}),):
        el = OxmlElement(tag)
        for k, v in attrs.items():
            el.set(qn(k), v)
        run._r.append(el)
    instr = OxmlElement("w:instrText"); instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "; run._r.append(instr)
    end = OxmlElement("w:fldChar"); end.set(qn("w:fldCharType"), "end"); run._r.append(end)
    fp.runs[0].font.name = "Calibri"; fp.runs[0].font.size = Pt(11)

    doc.save(out_path)


def run_full_pipeline(kr_docx_path: str, out_english_docx: str, out_xlsx: str,
                      provider: str = "auto", model: Optional[str] = None,
                      api_key: Optional[str] = None, log=None,
                      source_lang: str = "korean",
                      target_lang: str = "english",
                      qa_model: Optional[str] = None) -> Dict[str, Any]:
    """
    원문(source_lang, .docx) → [단락번호] → [번역(target_lang)] → 번역문 .docx
        → [독립 역번역 QA] .xlsx.
    번역과 QA는 서로 다른 요청(무상태)으로 수행되어 문맥이 공유되지 않는다.
    · qa_model: 검수(QA)에만 쓸 모델. 번역과 '다른 모델'을 지정하면 같은 모델이
      자기 번역을 채점하면서 생기는 확증편향을 줄일 수 있다(공급자·API 키는 동일).
      비워 두면 번역과 같은 모델로 검수한다(기존 동작).
    · 단락번호 삽입: 원문이 한국어/일본어(【】 표기)일 때만 시도(이미 있으면 건너뜀).
    · 미국식 영문 서식(.docx): 번역 대상이 영어일 때만 적용, 그 외는 평문 .docx.
    """
    import tempfile
    src = normalize_lang(source_lang, DEFAULT_SOURCE_LANG)
    tgt = normalize_lang(target_lang, DEFAULT_TARGET_LANG)
    def _log(m):
        (log or (lambda x: print(x, file=sys.stderr)))(m)
    if src == tgt:
        raise RuntimeError("원문 언어와 번역 대상 언어가 같습니다. 서로 다른 언어를 선택하세요.")

    picked = resolve_provider(provider, model, api_key)
    if picked is None:
        raise RuntimeError("번역·검수에는 API 키가 필요합니다. 웹 UI에서 키를 입력하거나 "
                           "OPENAI_API_KEY 등 환경변수를 설정하세요.")
    name, mdl, complete = picked
    engine = f"{name}/{mdl}"

    # 1) 단락번호 삽입 (한국어/일본어 원문에만, 이미 있으면 건너뜀)
    kr_paras_raw = read_docx_paragraphs(kr_docx_path)
    if src in ("korean", "japanese"):
        numbered, last, already = renumber_korean_paragraphs(kr_paras_raw)
        if already:
            _log("[1/4] 원문에 이미 단락번호가 있어 번호 삽입을 건너뜁니다(서식 유지).")
        else:
            _log(f"[1/4] 원문 단락번호 삽입 완료 — 마지막 [{last:04d}]")
    else:
        numbered, last = kr_paras_raw, 0
        _log(f"[1/4] {lang_ko(src)} 원문 — 단락번호 삽입 단계 건너뜀.")

    # 2) 번역 (역번역 QA와 독립된 호출)
    _log(f"[2/4] 번역 시작 ({engine}, {lang_ko(src)}→{lang_ko(tgt)})...")
    translated = translate_document(numbered, src, tgt, complete, log=log)
    # 번역되지 않고 원문이 그대로 남은 문단 수(부분 실패 감지용)
    untranslated = sum(1 for a, b in zip(numbered, translated) if a.strip() and a == b)
    if untranslated:
        _log(f"[2/4] ⚠ {untranslated}개 문단이 번역되지 않았습니다(원문 유지).")

    # 3) 번역문 .docx 생성 (다운로드 대상)
    if tgt == "english":
        build_formatted_english_docx(translated, out_english_docx)
        _log(f"[3/4] 영문 서식 문서 생성: {out_english_docx}")
    else:
        build_plain_docx(translated, out_english_docx)
        _log(f"[3/4] {lang_ko(tgt)} 번역 문서 생성(평문 서식): {out_english_docx}")

    # 4) 독립 QA — 번역 문맥을 공유하지 않도록 '텍스트 파일'로만 넘겨 재요청
    tmp = tempfile.mkdtemp(prefix="pipe_")
    kr_txt = os.path.join(tmp, "src_numbered.txt")
    en_txt = os.path.join(tmp, "tgt_translated.txt")
    with open(kr_txt, "w", encoding="utf-8") as f:
        f.write("\n".join(numbered))
    with open(en_txt, "w", encoding="utf-8") as f:
        f.write("\n".join(translated))
    # ★ 확증편향 완화 — 번역한 모델과 '다른 모델'로 검수한다(공급자·키는 그대로).
    #   같은 가중치가 자기 번역을 다시 보면 같은 판단을 반복해 오류를 놓치기 쉽다.
    qa_mdl = (qa_model or "").strip() or model
    if qa_mdl and qa_mdl != mdl:
        _log(f"[4/4] 독립 역번역 QA 시작 — 교차 검증: 번역 {mdl} → 검수 {qa_mdl}")
    else:
        _log(f"[4/4] 독립 역번역 QA 시작 — ⚠ 번역과 같은 모델({mdl})로 검수합니다. "
             "QA 모델을 다르게 지정하면 자기 번역 편향을 줄일 수 있습니다.")
    info = run_qa(kr_txt, en_txt, out_xlsx, use_llm=True,
                  provider=provider, model=qa_mdl, api_key=api_key, log=log,
                  source_lang=src, target_lang=tgt)
    qa_engine = info.get("engine", "-")
    info.update({"english_docx": out_english_docx, "last_para": last,
                 "engine": engine, "qa_engine": qa_engine,
                 "cross_checked": bool(qa_mdl and qa_mdl != mdl),
                 "source_lang": src, "target_lang": tgt,
                 "untranslated": untranslated})
    return info


def build_plain_docx(paras: List[str], out_path: str) -> None:
    """영어가 아닌 번역 대상 언어를 위한 간단한 평문 .docx (특수 서식 없음)."""
    from docx import Document
    from docx.shared import Pt, Cm
    from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
    doc = Document()
    sec = doc.sections[0]
    sec.top_margin = Cm(3.0); sec.bottom_margin = Cm(3.0)
    sec.left_margin = Cm(2.5); sec.right_margin = Cm(2.5)
    for text in paras:
        p = doc.add_paragraph(text or "")
        pf = p.paragraph_format
        pf.line_spacing_rule = WD_LINE_SPACING.ONE_POINT_FIVE
        pf.first_line_indent = Cm(1.0)
        for r in p.runs:
            r.font.size = Pt(11)
    doc.save(out_path)


def _lang_options(selected: str) -> str:
    return "\n".join(
        f'<option value="{code}"{" selected" if code == selected else ""}>'
        f'{LANGUAGES[code]["ko"]} ({LANGUAGES[code]["en"]})</option>'
        for code in LANGUAGES)


def _pipeline_page(has_key: bool, keyinfo: str, provider_options: str) -> str:
    """원스톱 파이프라인 웹 페이지(원문 업로드 → 번역문+QA zip 다운로드)."""
    src_opts = _lang_options(DEFAULT_SOURCE_LANG)
    tgt_opts = _lang_options(DEFAULT_TARGET_LANG)
    return f"""<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>원스톱 번역·검수 파이프라인</title>
<style>
:root{{color-scheme:light dark}} *{{box-sizing:border-box}}
body{{font-family:-apple-system,'Malgun Gothic','맑은 고딕',sans-serif;
 max-width:680px;margin:0 auto;padding:32px 20px;line-height:1.6;color:#1a1a1a;background:#fafafa}}
@media(prefers-color-scheme:dark){{body{{color:#eee;background:#1a1a1a}}}}
h1{{font-size:22px;margin:0 0 4px}} .sub{{color:#888;font-size:14px;margin-bottom:8px}}
a{{color:#1F4E79}} @media(prefers-color-scheme:dark){{a{{color:#7ab7f0}}}}
.card{{background:#fff;border:1px solid #e0e0e0;border-radius:12px;padding:24px;margin:16px 0}}
@media(prefers-color-scheme:dark){{.card{{background:#242424;border-color:#3a3a3a}}}}
h2{{font-size:15px;margin:0 0 2px}}
label{{display:block;font-weight:600;margin:14px 0 6px;font-size:14px}}
input[type=file]{{width:100%;padding:10px;border:1px dashed #bbb;border-radius:8px;background:transparent;color:inherit}}
input[type=password],input[type=text],select{{width:100%;padding:10px;border:1px solid #bbb;
 border-radius:8px;background:transparent;color:inherit;font-size:14px;font-family:inherit}}
.steps{{font-size:13px;color:#888;margin:0 0 8px;padding-left:18px}}
button{{width:100%;margin-top:22px;padding:14px;font-size:16px;font-weight:700;
 border:0;border-radius:10px;background:#1F4E79;color:#fff;cursor:pointer}}
button:disabled{{background:#999;cursor:not-allowed}}
.note{{font-size:13px;color:#888;margin-top:10px}}
.badge{{display:inline-block;font-size:12px;padding:3px 10px;border-radius:20px;
 background:#fdecea;color:#b0281a}}
.badge.ok{{background:#e3f2e3;color:#1a7a1a}}
#status{{margin-top:16px;font-size:14px;white-space:pre-wrap}}
.spin{{display:inline-block;width:14px;height:14px;border:2px solid #ccc;border-top-color:#1F4E79;
 border-radius:50%;animation:s .8s linear infinite;vertical-align:middle;margin-right:8px}}
@keyframes s{{to{{transform:rotate(360deg)}}}}
</style></head><body>
<h1>원스톱 번역·검수 파이프라인</h1>
<div class="sub"><a href="/">← 검수(QA)만 하기</a></div>
<ol class="steps">
 <li>원문(.docx) — 한국어/일본어면 <b>[0001] 단락번호</b> 자동 삽입(이미 있으면 유지)</li>
 <li>선택한 <b>대상 언어로 특허 번역</b></li>
 <li>번역문 <b>.docx</b> 다운로드(영어 대상은 미국식 서식 적용)</li>
 <li>번역과 <b>독립된 요청</b>으로 역번역 <b>QA</b>(.xlsx) — 자기 번역 편향 방지</li>
</ol>
<form id="f">
 <div class="card">
  <label>① 원문 파일 &nbsp;<span class="note">.docx (특허명세서)</span></label>
  <input type="file" name="korean" accept=".docx" required>
  <label for="source_lang">② 원문 언어</label>
  <select id="source_lang" name="source_lang">{src_opts}</select>
  <label for="target_lang">③ 번역 대상 언어</label>
  <select id="target_lang" name="target_lang">{tgt_opts}</select>
  <div class="note">원문 언어와 대상 언어는 서로 달라야 합니다.</div>
 </div>
 <div class="card">
  <h2>AI 플랫폼 &amp; API 키</h2>
  <div class="note">현재: <span class="badge" id="keybadge">{keyinfo}</span> — 번역·검수 모두 키가 필요합니다.</div>
  <label for="provider">AI 플랫폼</label>
  <select id="provider" name="provider"><option value="auto">자동 (키 형식으로 판별)</option>
{provider_options}
  </select>
  <label for="apikey">API 키</label>
  <input type="password" id="apikey" name="apikey" autocomplete="off" spellcheck="false"
         placeholder="sk-… (GPT) / sk-ant-… (Claude) / AIza… (Gemini)">
  <label for="model">번역 모델 ID <span class="note">(선택 — 비우면 기본값)</span></label>
  <input type="text" id="model" name="model" autocomplete="off" spellcheck="false">
  <label for="qa_model">QA 검수 모델 ID
    <span class="note">(권장 — 번역과 <b>다른 모델</b>로 교차 검증)</span></label>
  <input type="text" id="qa_model" name="qa_model" autocomplete="off" spellcheck="false"
         placeholder="예: gpt-4o — 비우면 번역과 같은 모델(자기 검수)">
  <div class="note" id="xcheck"></div>
  <div class="note">번역한 모델이 자기 번역을 채점하면 오류를 놓치기 쉽습니다(확증편향).
   같은 API 키·공급자를 그대로 쓰면서 검수 모델만 다르게 지정할 수 있습니다.</div>
  <div class="note">키는 이 요청 처리 중에만 메모리에서 사용하며 저장하지 않습니다.</div>
  <button type="submit" id="btn">번역 + 검수 실행 (zip 다운로드)</button>
  <div id="status"></div>
 </div>
</form>
<script>
const f=document.getElementById('f'), btn=document.getElementById('btn'), st=document.getElementById('status');
const key=document.getElementById('apikey'), prov=document.getElementById('provider');
const badge=document.getElementById('keybadge');
const LABEL={{openai:'OpenAI (GPT)',anthropic:'Anthropic (Claude)',gemini:'Google (Gemini)'}};

// 키 형식으로 공급자를 추정한다(서버의 _guess_provider_from_key 와 동일한 규칙).
function guess(k){{
  if(k.startsWith('sk-ant-')) return 'anthropic';
  if(k.startsWith('sk-')||k.startsWith('sess-')) return 'openai';
  if(k.startsWith('AIza')) return 'gemini';
  return '';
}}
// 입력할 때마다 배지를 갱신한다(기존에는 고정 문구라 키를 넣어도 바뀌지 않았다).
function refresh(){{
  const k=key.value.trim();
  if(!k){{
    badge.textContent='아래에 API 키를 입력하세요';
    badge.classList.remove('ok');
    return;
  }}
  const p = prov.value!=='auto' ? prov.value : guess(k);
  badge.textContent = p ? ('입력한 키 사용 — '+LABEL[p])
                        : '키 형식을 알 수 없습니다 — AI 플랫폼을 직접 선택하세요';
  badge.classList.toggle('ok', !!p);
}}
key.addEventListener('input', refresh);
prov.addEventListener('change', refresh);
refresh();

// 번역 모델과 검수 모델이 다른지(교차 검증인지) 실시간으로 보여준다.
const mdl=document.getElementById('model'), qamdl=document.getElementById('qa_model');
const xck=document.getElementById('xcheck');
function xrefresh(){{
  const a=mdl.value.trim(), b=qamdl.value.trim();
  if(b && b!==a){{
    xck.textContent='✅ 교차 검증 — 번역: '+(a||'기본 모델')+'  →  검수: '+b;
    xck.style.color='#1a7a1a';
  }} else {{
    xck.textContent='⚠ 자기 검수 — 번역한 모델이 자기 번역을 채점합니다(오류를 놓칠 수 있음).';
    xck.style.color='#b0281a';
  }}
}}
mdl.addEventListener('input', xrefresh);
qamdl.addEventListener('input', xrefresh);
xrefresh();

f.addEventListener('submit', async e=>{{
  e.preventDefault();
  if(!key.value.trim()){{
    st.textContent='오류: API 키를 입력하세요.'; key.focus(); return;
  }}
  btn.disabled=true;
  st.innerHTML='<span class="spin"></span>번역 후 독립 검수까지 진행 중… 문서 길이에 따라 1~3분 걸릴 수 있어요.';
  try{{
    const res=await fetch('/run-pipeline',{{method:'POST',body:new FormData(f)}});
    if(!res.ok){{ st.textContent='오류: '+(await res.text()); btn.disabled=false; return; }}
    const blob=await res.blob();
    let cd='완료'; try{{cd=decodeURIComponent(res.headers.get('X-Summary')||'');}}catch(_e){{}}
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a'); a.href=url; a.download='결과.zip'; a.click(); URL.revokeObjectURL(url);
    st.textContent='✅ '+cd+'  (영문.docx + QA.xlsx 를 zip 으로 다운로드했습니다)';
  }}catch(err){{ st.textContent='오류: '+err; }}
  btn.disabled=false;
}});
</script>
</body></html>"""


# ======================================================================
# 8. 로컬 웹 서버 (브라우저에서 업로드 → 검수 → 다운로드)
# ======================================================================
def serve_web(host: str = "127.0.0.1", port: int = 8000) -> None:
    """
    localhost 웹 UI. 두 개의 docx/txt 파일을 업로드하면 검수 후
    xlsx 를 즉시 내려받는다. Flask 사용.
    """
    try:
        from flask import Flask, request, send_file, Response
    except ImportError:
        print("웹 서버에는 Flask 가 필요합니다.  →  pip install flask", file=sys.stderr)
        sys.exit(1)
    import tempfile
    import webbrowser
    from threading import Timer

    # 웹 UI 는 화면에서 입력한 키만 사용한다(환경변수 키는 참조하지 않는다).
    has_key = False
    keyinfo = "아래에 API 키를 입력하세요"
    provider_options = "\n".join(
        f'    <option value="{p}">{PROVIDER_LABEL[p]}</option>'
        for p in PROVIDERS)

    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 64 * 1024 * 1024  # 64MB 업로드 한도

    PAGE = f"""<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>특허 번역 검수</title>
<style>
:root{{color-scheme:light dark}}
*{{box-sizing:border-box}}
body{{font-family:-apple-system,'Malgun Gothic','맑은 고딕',sans-serif;
 max-width:680px;margin:0 auto;padding:32px 20px;line-height:1.6;color:#1a1a1a;background:#fafafa}}
@media(prefers-color-scheme:dark){{body{{color:#eee;background:#1a1a1a}}}}
h1{{font-size:22px;margin:0 0 4px}}
.sub{{color:#888;font-size:14px;margin-bottom:24px}}
.card{{background:#fff;border:1px solid #e0e0e0;border-radius:12px;padding:24px;margin-bottom:16px}}
@media(prefers-color-scheme:dark){{.card{{background:#242424;border-color:#3a3a3a}}}}
h2{{font-size:15px;margin:0 0 2px}}
label{{display:block;font-weight:600;margin:14px 0 6px;font-size:14px}}
input[type=file]{{width:100%;padding:10px;border:1px dashed #bbb;border-radius:8px;background:transparent;color:inherit}}
input[type=password],input[type=text],select{{width:100%;padding:10px;border:1px solid #bbb;
 border-radius:8px;background:transparent;color:inherit;font-size:14px;font-family:inherit}}
.row{{display:flex;gap:8px;align-items:center;margin-top:16px}}
.row input{{width:auto}}
button{{width:100%;margin-top:22px;padding:14px;font-size:16px;font-weight:700;
 border:0;border-radius:10px;background:#1F4E79;color:#fff;cursor:pointer}}
button:disabled{{background:#999;cursor:not-allowed}}
.note{{font-size:13px;color:#888;margin-top:10px}}
.badge{{display:inline-block;font-size:12px;padding:3px 10px;border-radius:20px;
 background:#fdecea;color:#b0281a;transition:background .15s,color .15s}}
.badge.ok{{background:#e3f2e3;color:#1a7a1a}}
#status{{margin-top:16px;font-size:14px;white-space:pre-wrap}}
.spin{{display:inline-block;width:14px;height:14px;border:2px solid #ccc;border-top-color:#1F4E79;
 border-radius:50%;animation:s .8s linear infinite;vertical-align:middle;margin-right:8px}}
@keyframes s{{to{{transform:rotate(360deg)}}}}
</style></head><body>
<h1>특허 번역 품질 검수</h1>
<div class="sub">국문 원문과 AI 영문 번역을 업로드하면 4열(원문 · 영문 · 1차 오류 · 비문 오류)
 검수 스프레드시트를 생성합니다. &nbsp;·&nbsp; <a href="/pipeline">무형식 국문 → 번역 → 검수 원스톱 →</a></div>
<form id="f">
 <div class="card">
  <label>① 원문 (국문) 파일 &nbsp;<span class="note">.docx 또는 .txt</span></label>
  <input type="file" name="korean" accept=".docx,.txt" required>
  <label>② AI 영문 번역 파일 &nbsp;<span class="note">.docx 또는 .txt</span></label>
  <input type="file" name="english" accept=".docx,.txt" required>
 </div>

 <div class="card">
  <h2>③ AI 플랫폼 &amp; API 키</h2>
  <div class="note">현재 상태:
    <span class="badge{' ok' if has_key else ''}" id="keybadge">{keyinfo}</span><br>
    이 화면에 입력한 키만 사용합니다(키는 저장되지 않습니다).</div>
  <label for="provider">AI 플랫폼</label>
  <select id="provider" name="provider">
    <option value="auto">자동 (키 형식으로 판별)</option>
{provider_options}
  </select>
  <label for="apikey">API 키</label>
  <input type="password" id="apikey" name="apikey" autocomplete="off" spellcheck="false"
         placeholder="sk-… (GPT) / sk-ant-… (Claude) / AIza… (Gemini)">
  <label for="model">모델 ID <span class="note">(선택 — 비우면 기본값)</span></label>
  <input type="text" id="model" name="model" autocomplete="off" spellcheck="false"
         placeholder="기본: {DEFAULT_OPENAI_MODEL} / {MODEL_ID} / {DEFAULT_GEMINI_MODEL}">
  <div class="note">키는 이 검수 요청을 처리하는 동안 메모리에서만 사용하며,
    파일이나 로그에 저장하지 않습니다. 브라우저에도 저장되지 않습니다.</div>
 </div>

 <div class="card">
  <div class="row">
    <input type="checkbox" id="llm" name="llm" value="1" {'checked' if has_key else ''}>
    <label for="llm" style="margin:0">LLM 심층 검수 (단어 단위 누락 + 비문 탐지)</label>
  </div>
  <div class="note">체크 해제 시 규칙 기반(오프라인) 검사만 수행합니다.
    체크했는데 사용할 수 있는 키가 없으면 규칙 검사만 수행됩니다.</div>
  <button type="submit" id="btn">검수 실행 &amp; 다운로드</button>
  <div id="status"></div>
 </div>
</form>
<script>
const f=document.getElementById('f'), btn=document.getElementById('btn'), st=document.getElementById('status');
const key=document.getElementById('apikey'), llm=document.getElementById('llm');
const prov=document.getElementById('provider'), badge=document.getElementById('keybadge');
const LABEL={{openai:'OpenAI (GPT)',anthropic:'Anthropic (Claude)',gemini:'Google (Gemini)'}};
const ENV_INFO={json.dumps(keyinfo, ensure_ascii=False)}, ENV_HAS={'true' if has_key else 'false'};

// 키 형식으로 공급자를 추정한다(서버의 _guess_provider_from_key 와 동일한 규칙).
function guess(k){{
  if(k.startsWith('sk-ant-')) return 'anthropic';
  if(k.startsWith('sk-')||k.startsWith('sess-')) return 'openai';
  if(k.startsWith('AIza')) return 'gemini';
  return '';
}}

// 입력 상태에 따라 배지를 실시간으로 갱신한다.
function refresh(){{
  const k=key.value.trim();
  if(k){{
    const p = prov.value!=='auto' ? prov.value : guess(k);
    badge.textContent = p ? ('입력한 키 사용 — '+LABEL[p]) : '입력한 키 사용 — 플랫폼을 선택하세요';
    badge.classList.toggle('ok', !!p);
  }} else {{
    badge.textContent = ENV_INFO;
    badge.classList.toggle('ok', ENV_HAS);
  }}
}}
// 키를 입력하면 LLM 심층 검수를 자동으로 켠다.
key.addEventListener('input', ()=>{{ if(key.value.trim()) llm.checked=true; refresh(); }});
prov.addEventListener('change', refresh);
refresh();
f.addEventListener('submit', async e=>{{
  e.preventDefault();
  btn.disabled=true;
  st.innerHTML='<span class="spin"></span>검수 중입니다… 문서 길이에 따라 20~60초 걸릴 수 있어요.';
  try{{
    const res=await fetch('/run',{{method:'POST',body:new FormData(f)}});
    if(!res.ok){{ st.textContent='오류: '+(await res.text()); btn.disabled=false; return; }}
    const blob=await res.blob();
    let cd='완료'; try{{cd=decodeURIComponent(res.headers.get('X-Summary')||'');}}catch(_e){{}}
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url; a.download='번역검수결과.xlsx'; a.click(); URL.revokeObjectURL(url);
    st.textContent='✅ '+cd+'  (파일이 다운로드되었습니다)';
  }}catch(err){{ st.textContent='오류: '+err; }}
  btn.disabled=false;
}});
</script>
</body></html>"""

    @app.route("/")
    def index():
        return Response(PAGE, mimetype="text/html")

    @app.route("/pipeline")
    def pipeline_page():
        return Response(_pipeline_page(has_key, keyinfo, provider_options),
                        mimetype="text/html")

    @app.route("/run-pipeline", methods=["POST"])
    def run_pipeline():
        kf = request.files.get("korean")
        if not kf or not kf.filename:
            return Response("원문 파일을 선택하세요.", status=400)
        provider = request.form.get("provider") or "auto"
        if provider not in ("auto",) + PROVIDERS:
            provider = "auto"
        src = normalize_lang(request.form.get("source_lang"), DEFAULT_SOURCE_LANG)
        tgt = normalize_lang(request.form.get("target_lang"), DEFAULT_TARGET_LANG)
        if src == tgt:
            return Response("원문 언어와 번역 대상 언어가 같습니다. 서로 다른 언어를 선택하세요.",
                            status=400)
        api_key = (request.form.get("apikey") or "").strip() or None
        model = (request.form.get("model") or "").strip() or None
        # 검수 전용 모델(비우면 번역과 같은 모델). 같은 키·공급자를 그대로 쓴다.
        qa_model = (request.form.get("qa_model") or "").strip() or None
        if not api_key:
            return Response("파이프라인은 번역·검수에 API 키가 필요합니다. 키를 입력하세요.",
                            status=400)
        tmp = tempfile.mkdtemp(prefix="patpipe_")
        kp = os.path.join(tmp, "src_" + os.path.basename(kf.filename))
        tgt_name = f"번역문_{LANGUAGES[tgt]['en']}.docx"
        eng = os.path.join(tmp, tgt_name)
        xlsx = os.path.join(tmp, "번역검수결과.xlsx")
        kf.save(kp)
        try:
            info = run_full_pipeline(kp, eng, xlsx, provider=provider,
                                     model=model, api_key=api_key,
                                     source_lang=src, target_lang=tgt,
                                     qa_model=qa_model)
        except Exception as e:  # noqa: BLE001
            return Response(f"파이프라인 실패: {e}", status=500)
        finally:
            api_key = None
        # 번역문 .docx + QA .xlsx 를 zip 으로 묶어 한 번에 내려준다.
        import zipfile as _zip
        zpath = os.path.join(tmp, "결과.zip")
        with _zip.ZipFile(zpath, "w", _zip.ZIP_DEFLATED) as z:
            z.write(eng, tgt_name)
            z.write(xlsx, "번역검수결과.xlsx")
        from urllib.parse import quote
        pair = f"{lang_ko(src)}→{lang_ko(tgt)}"
        summary = (f"{pair} · QA 세그먼트 {info['segments']}개 · "
                   f"1차 오류 {info['primary']}건 · 비문 {info['grammar']}건 · "
                   f"번역 {info['engine']} → 검수 {info.get('qa_engine', '-')}")
        summary += " · ✅ 교차 검증" if info.get("cross_checked") else " · ⚠ 자기 검수(동일 모델)"
        if info.get("untranslated"):
            summary += f" · ⚠ 미번역 {info['untranslated']}문단(원문 유지)"
        resp = send_file(zpath, as_attachment=True, download_name="결과.zip",
                         mimetype="application/zip")
        resp.headers["X-Summary"] = quote(summary)
        return resp

    @app.route("/run", methods=["POST"])
    def run():
        kf = request.files.get("korean")
        ef = request.files.get("english")
        if not kf or not ef or not kf.filename or not ef.filename:
            return Response("원문/번역 파일을 모두 선택하세요.", status=400)
        use_llm = request.form.get("llm") == "1"
        provider = request.form.get("provider") or "auto"
        if provider not in ("auto",) + PROVIDERS:
            provider = "auto"
        # 사용자가 입력한 키는 이 요청 처리 중에만 쓰고 저장하지 않는다.
        api_key = (request.form.get("apikey") or "").strip() or None
        model = (request.form.get("model") or "").strip() or None
        if use_llm and not api_key:
            return Response("API 키를 입력하거나, LLM 심층 검수를 해제하고 다시 실행하세요.",
                            status=400)
        tmp = tempfile.mkdtemp(prefix="patqa_")
        kp = os.path.join(tmp, "kr_" + os.path.basename(kf.filename))
        ep = os.path.join(tmp, "en_" + os.path.basename(ef.filename))
        op = os.path.join(tmp, "번역검수결과.xlsx")
        kf.save(kp); ef.save(ep)
        try:
            info = run_qa(kp, ep, op, use_llm=use_llm, provider=provider,
                          model=model, api_key=api_key)
        except Exception as e:  # noqa: BLE001
            return Response(f"검수 실패: {e}", status=500)
        finally:
            api_key = None      # 요청 종료 시 메모리에서 참조 제거
        from urllib.parse import quote
        summary = (f"세그먼트 {info['segments']}개 · 1차 오류 {info['primary']}건 · "
                   f"비문 오류 {info['grammar']}건 · 엔진 {info['engine']}")
        resp = send_file(op, as_attachment=True,
                         download_name="번역검수결과.xlsx",
                         mimetype="application/vnd.openxmlformats-officedocument."
                                  "spreadsheetml.sheet")
        # HTTP 헤더는 latin-1 만 허용 → 한글 요약은 URL 인코딩하여 전달(브라우저에서 디코딩)
        resp.headers["X-Summary"] = quote(summary)
        return resp

    url = f"http://{host}:{port}/"
    print(f"\n  ▶ 로컬 웹 서버 실행: {url}", file=sys.stderr)
    print(f"    {keyinfo}. 브라우저에서 파일을 업로드하세요. (종료: Ctrl+C)\n",
          file=sys.stderr)
    Timer(0.8, lambda: webbrowser.open(url)).start()
    app.run(host=host, port=port, debug=False)


def main():
    ap = argparse.ArgumentParser(
        description="국문↔영문 특허 번역 QA 스프레드시트 생성기")
    ap.add_argument("--korean", "-k", help="원문 국문 파일(.docx/.txt)")
    ap.add_argument("--english", "-e", help="AI 영문 번역 파일(.docx/.txt)")
    ap.add_argument("--out", "-o", default="번역검수결과.xlsx", help="출력 xlsx 경로")
    ap.add_argument("--model", default=None,
                    help=f"(선택) 모델 ID. 기본: OpenAI={DEFAULT_OPENAI_MODEL}, "
                         f"Anthropic={MODEL_ID}, Gemini={DEFAULT_GEMINI_MODEL}")
    ap.add_argument("--provider", default="auto",
                    choices=["auto", *PROVIDERS],
                    help="LLM 공급자. auto=환경변수에 있는 키를 자동 선택")
    ap.add_argument("--api-key", dest="api_key", default=None,
                    help="(선택) API 키를 직접 전달. 없으면 환경변수를 사용")
    ap.add_argument("--llm", action="store_true",
                    help="LLM 심층 검수(역번역·단어 단위 누락 대조·비문 탐지) 수행. "
                         "--api-key 또는 OPENAI_API_KEY / ANTHROPIC_API_KEY / "
                         "GEMINI_API_KEY 환경변수 필요")
    ap.add_argument("--list-models", action="store_true", dest="list_models",
                    help="이 키로 사용 가능한 Gemini 모델 목록을 출력하고 종료")
    ap.add_argument("--rpm", type=int, default=None,
                    help="분당 요청 수 상한(429 방지). 0=제한 없음. "
                         "기본: Gemini=10, 그 외 무제한")
    ap.add_argument("--workers", type=int, default=None,
                    help="동시 요청 수. 기본: Gemini=2, 그 외 6")
    ap.add_argument("--serve", action="store_true",
                    help="로컬 웹 서버 실행(브라우저에서 업로드·다운로드)")
    ap.add_argument("--host", default="127.0.0.1", help="웹 서버 호스트")
    ap.add_argument("--port", type=int, default=8000, help="웹 서버 포트")
    ap.add_argument("--pipeline", action="store_true",
                    help="원스톱: 원문(-k)에 단락번호 삽입 → 대상 언어로 번역(.docx) "
                         "→ 독립 QA(.xlsx). 번역과 QA는 별개 요청으로 수행됨.")
    ap.add_argument("--qa-model", dest="qa_model", default=None,
                    help="(권장) 검수(QA)에만 쓸 모델 ID. 번역과 다른 모델을 지정하면 "
                         "같은 모델이 자기 번역을 채점하는 확증편향을 줄인다. "
                         "공급자·API 키는 --model 과 동일하게 사용한다.")
    ap.add_argument("--eng-out", dest="eng_out", default=None,
                    help="파이프라인 번역문 .docx 출력 경로(기본: <원문>_번역.docx)")
    ap.add_argument("--source-lang", dest="source_lang", default=DEFAULT_SOURCE_LANG,
                    choices=list(LANGUAGES.keys()),
                    help="원문 언어(korean/japanese/chinese/english). 기본: korean")
    ap.add_argument("--target-lang", dest="target_lang", default=DEFAULT_TARGET_LANG,
                    choices=list(LANGUAGES.keys()),
                    help="번역 대상 언어(korean/japanese/chinese/english). 기본: english")
    args = ap.parse_args()

    _LIMIT_OVERRIDE["rpm"] = args.rpm
    _LIMIT_OVERRIDE["workers"] = args.workers

    if args.list_models:
        key = (args.api_key or "").strip() or env_api_key("gemini")
        if not key:
            print("오류: Gemini API 키가 없습니다. --api-key 또는 "
                  "GEMINI_API_KEY 환경변수를 설정하세요.", file=sys.stderr)
            sys.exit(1)
        for name in gemini_list_models(key):
            print(name)
        return

    if args.serve:
        serve_web(args.host, args.port)
        return

    if args.pipeline:
        if not args.korean:
            print("오류: 원문 파일을 -k 로 지정하세요. 예) "
                  "python patent_translation_qa_translate.py --pipeline -k 원문.docx "
                  "--source-lang japanese --target-lang english",
                  file=sys.stderr)
            sys.exit(1)
        if args.source_lang == args.target_lang:
            print("오류: 원문 언어와 번역 대상 언어가 같습니다.", file=sys.stderr)
            sys.exit(1)
        base = os.path.splitext(args.korean)[0]
        eng_out = args.eng_out or f"{base}_번역_{lang_en(args.target_lang)}.docx"
        xlsx = args.out if args.out != "번역검수결과.xlsx" else base + "_QA.xlsx"
        info = run_full_pipeline(args.korean, eng_out, xlsx,
                                 provider=args.provider, model=args.model,
                                 api_key=args.api_key,
                                 source_lang=args.source_lang,
                                 target_lang=args.target_lang,
                                 qa_model=args.qa_model)
        print(f"\n번역 문서: {info['english_docx']}", file=sys.stderr)
        print(f"QA 결과 : {xlsx}  (이슈 {info['issues']}건, "
              f"{lang_ko(args.source_lang)}→{lang_ko(args.target_lang)})", file=sys.stderr)
        return

    kr_path, en_path = args.korean, args.english
    if not kr_path or not en_path:
        kr_path, en_path = _pick_files_interactive(os.getcwd())
    if not kr_path or not en_path:
        print("오류: 원문/번역 파일을 지정하세요. 예) "
              "python patent_translation_qa.py -k 원문.docx -e 번역.docx\n"
              "  또는 웹 UI:  python patent_translation_qa.py --serve",
              file=sys.stderr)
        sys.exit(1)

    print(f"원문 로드: {kr_path}", file=sys.stderr)
    print(f"번역 로드: {en_path}", file=sys.stderr)
    run_qa(kr_path, en_path, args.out,
           use_llm=args.llm, provider=args.provider, model=args.model,
           api_key=args.api_key,
           source_lang=args.source_lang, target_lang=args.target_lang)


if __name__ == "__main__":
    main()