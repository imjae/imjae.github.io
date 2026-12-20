---
title: "HTTP 요청·응답·실패·취소를 작업 API로 이해하기"
description: "클라이언트에서 요청을 취소하면 서버에서 이미 시작한 작업도 같이 취소될까? 작업 API를 예로 들어 응답을 받은 경우와 받지 못한 경우부터 구분해 보자."
slug: "http-response-failure-cancellation"
date: "2022-01-18"
dateBasis: "notion"
updated: "2026-10-23"
topic: "notes"
kind: "note"
tags: ["HTTP", "JavaScript", "API", "Async"]
draft: false
---

## 응답을 받았는데 작업은 실패할 수 있다

<div id="응답을-받았는데-작업은-실패할-수-있습니다" aria-hidden="true" style="scroll-margin-top: 90px;"></div>

서버에 작업을 요청한 후 응답을 받기 전에 창을 닫았다고 가정해 보자. 다시 창을 열었을 때 해당 작업을 처음부터 다시 요청해도 될까?

[HTTP 노트](https://app.notion.com/p/3427b0bc1ead41f8bb221b8868318552)에는 간단한 개요만 적어 두었다. 이번에는 작업 하나를 요청하는 예제를 작성해 어느 시점에 실패했는지를 구분해 보자. 한 가지 짚고 넘어갈 부분은 노트에 적어 둔 ‘무상태는 서버가 상태를 전혀 보관하지 않는다’는 설명이다. 세션·DB·작업 상태를 서버가 저장할 수 있으며 HTTP의 요청 의미와 별개이다.

HTTP/1.1·HTTP/2를 TCP 기반으로 보는 설명을 HTTP 전체의 유일한 전송으로 일반화하지 않는다. HTTP/3는 QUIC을 사용한다. 여기서는 전송 구현보다 애플리케이션 요청·응답에 집중한다. [MDN HTTP 개요](https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview), [HTTP/3 RFC 9114](https://www.rfc-editor.org/rfc/rfc9114)

| 관찰 | 의미 |
| --- | --- |
| HTTP 200 | 요청 처리가 해당 응답 의미로 성공, body의 작업 상태는 별도 |
| HTTP 202 | 처리를 받아들였음, 작업 완료 보장 아님 |
| HTTP 404·500 | HTTP 응답은 받았음, 성공 상태와 다름 |
| fetch reject | 네트워크·취소·정책 오류 등, HTTP 상태가 없을 수 있음 |

## 응답 검사 모델

Node.js 24의 내장 Response를 사용한다. 외부 서버나 실제 계정에 연결하지 않는다. `http.mjs`로 저장해 실행한다.

```javascript
async function readTask(response) {
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (!(response.headers.get('content-type') || '').includes('application/json'))
    throw new Error('content type');
  const body = await response.json();
  if (!body || typeof body !== 'object' || typeof body.status !== 'string')
    throw new Error('body');
  return body.status;
}
console.log(await readTask(Response.json({status:'running'},{status:202})));
try { await readTask(new Response('missing',{status:404})); }
catch (error) { console.log(error.message); }
```

```text
running
HTTP 404
```

fetch는 404·500 응답을 받았다는 이유만으로 반드시 reject하지 않는다. response.ok·status를 검사하고 본문 스키마도 검사한다. 유효한 JSON은 작업 결과 타입까지 유효하다는 뜻이 아니다. [Fetch 사용 설명](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch)

## 취소와 재시도는 서버의 계약까지 본다

<div id="취소와-재시도는-서버의-계약까지-봅니다" aria-hidden="true" style="scroll-margin-top: 90px;"></div>

AbortController는 클라이언트가 응답을 더 기다리지 않도록 할 수 있다. 이미 서버에서 시작한 빌드·결제를 되돌린다는 뜻은 아니다. 가상의 작업 취소 API가 있다면 권한·중복 요청·이미 완료된 경우의 결과를 별도로 정의한다.

네트워크가 끊겼을 때 서버가 요청을 받았는지 알 수 없는 경우도 있다. 변경 요청을 무조건 재전송하면 작업이 두 번 생길 수 있다. 서버의 idempotency key나 동일 작업 식별 계약을 사용하고, 조회 재시도도 제한·backoff·취소를 둔다. API에서 해당 동작을 보장해 주지 않는다면 클라이언트만으로는 중복을 완전히 막기 어렵다.

## 실습과 풀이

1. 200 응답 body를 status=failed로 바꾼다. **풀이:** HTTP 조회 성공과 조회한 작업의 실패는 별개이다. UI는 body의 작업 상태를 표시해야 한다.
2. 응답을 application/json이지만 잘못된 문자열로 만든다. **풀이:** JSON 파싱 오류를 처리한다. content-type 검사만으로 내용이 정상이라고 보지 않는다.
3. POST 직후 응답이 끊겼다. **풀이:** 무조건 새 작업을 만들지 말고 요청 식별자로 처리 여부를 조회하거나 서버가 정한 멱등성 계약으로 재시도한다. 실제 서버에서도 같은 처리가 이루어지는지는 별도로 확인해야 한다.

설명과 예제 작성에 AI를 활용했다.

## 이어 읽기

[전체 글 목차](/writing/notion-study-reading-order/) · 다음 글: [Unity에서 클라우드 데이터에 접근할 때의 인증·SDK 경계](/writing/unity-cloud-auth-sdk-boundary/)
