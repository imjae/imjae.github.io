---
title: "텍스처 반복·필터링·mipmap을 같은 조건에서 비교하기"
description: "텍스처 좌표에 1보다 큰 값을 넘겨주면 어느 위치의 색을 읽어 올까? 같은 이미지로 반복 방식과 필터를 바꿔 보고 크기를 줄였을 때의 차이도 확인해 보자."
slug: "opengl-filtering-mipmaps"
date: "2023-06-25"
dateBasis: "notion"
updated: "2026-10-23"
topic: "graphics"
kind: "note"
tags: ["OpenGL", "Texture", "Sampling"]
draft: false
---

## 이미지 파일이 같아도 읽는 규칙에 따라 달라진다

<div id="이미지-파일이-같아도-읽는-규칙에-따라-달라집니다" aria-hidden="true" style="scroll-margin-top: 90px;"></div>

앞서 텍스처의 어느 위치에서 색을 읽어 올지 정해 주었다. 그렇다면 두 텍셀의 정가운데를 지정해 주었을 경우에는 어느 쪽의 색을 읽어 오게 될까?

[Textures 노트](https://app.notion.com/p/09cffc4abe964bc89989e30e866b84ae)에서 샘플링 부분을 분리했다. 객체·유닛·포맷은 [앞 글](/writing/opengl-texture-units-formats/)에서 다뤘다. 여기서는 UV가 범위를 벗어났을 때와 화면의 한 픽셀에 여러 텍셀이 들어갈 때 각각 어떤 값을 읽어 오는지 살펴보자.

Wrapping은 범위를 벗어난 UV의 처리이다. 필터는 선택된 이미지에서 주변 텍셀을 읽는 방식이다. mipmap은 같은 이미지를 여러 해상도로 준비하는 구조이다. 세 가지를 한 옵션으로 취급하지 않는다.

| 설정 | 다루는 문제 | 직접 바꿀 입력 |
| --- | --- | --- |
| Repeat / ClampToEdge | 0~1 밖 UV | UV 0~4 |
| Nearest / Linear | 한 레벨의 텍셀 사이 | 가까운 확대 사각형 |
| mipmap 필터 | 축소 시 사용할 레벨과 보간 | 먼 거리·기울어진 사각형 |

## mipmap을 생성하는 것과 사용하는 것은 다르다

<div id="mipmap을-생성하는-것과-사용하는-것은-다릅니다" aria-hidden="true" style="scroll-margin-top: 90px;"></div>

64×64 이미지는 32,16,8,4,2,1의 레벨로 줄일 수 있다. 이 정사각형 예에서 전체 텍셀 수는 5,461이고 원본은 4,096이다. 증가분은 약 1/3이지만 실제 GPU 메모리는 포맷·블록 압축·정렬에 따라 달라진다. 위의 비율은 계산에 사용한 조건에서 나온 값이다. 실제로 사용하는 메모리의 크기는 텍스처에 따라 달라질 수 있다.

기본 레벨 업로드가 끝난 뒤 실행하는 설정 구간이다.

```cpp
glBindTexture(GL_TEXTURE_2D, texture);
glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
glGenerateMipmap(GL_TEXTURE_2D);
glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
```

MIN_FILTER를 GL_LINEAR로 두면 mipmap을 만들어도 해당 축소 필터는 기본 레벨을 사용한다. 반대로 mipmap 필터를 지정하면서 필요한 레벨을 준비하지 않으면 텍스처 완전성 문제가 생길 수 있다. sampler 객체로 필터를 별도 지정했다면 그 설정도 조사한다.

MAG_FILTER에는 GL_NEAREST 또는 GL_LINEAR를 사용한다. mipmap 필터를 넣는 것은 잘못된 enum이다. [OpenGL glTexParameter](https://registry.khronos.org/OpenGL-Refpages/gl4/html/glTexParameter.xhtml)

GL_LINEAR_MIPMAP_LINEAR는 한 레벨 내부의 선형 보간과 레벨 사이 보간을 함께 사용한다. 레벨 선택은 단순한 카메라 거리 임계표가 아니라 화면에서 UV가 변하는 크기와 관계있다. 비스듬한 면은 같은 거리에서도 방향별 샘플 범위가 달라진다. 이방성 필터링은 별도 기능으로 다룬다.

## 비교 장면을 통제하기

자체 생성한 64×64 흑백 체크무늬를 동일한 두 사각형에 넣는다. 텍스처 데이터, 해상도, 카메라 경로, 조명과 출력 크기는 같게 유지한다. 차이는 필터 한 항목으로 제한한다. 확대에서 Nearest/Linear를 비교한 뒤 축소에서 mipmap 유무를 비교한다.

반복 경계에는 네 가장자리의 색이 다른 자체 테스트 이미지를 추가한다. ClampToEdge는 텍스처 가장자리의 색을 확장한다. 아틀라스 내부의 다른 스프라이트 경계까지 보호해 주지는 않는다. 아틀라스에는 padding·extrusion과 mip 레벨의 번짐을 함께 확인해야 한다. [LearnOpenGL의 필터·mipmap 설명](https://learnopengl.com/Getting-started/Textures)

## 실습과 풀이

1. UV를 0~4로 넓혀 Repeat와 ClampToEdge를 비교한다. **풀이:** Repeat는 패턴을 반복하고 Clamp는 바깥에서 가장자리 텍셀을 읽는다. 단순히 이미지를 확대하는 것과 UV 반복은 다르다.
2. mipmap 생성만 남기고 MIN_FILTER를 GL_NEAREST로 바꾼다. **풀이:** 기본 레벨의 최근접 샘플이다. ‘생성했다’는 사실만으로 레벨이 사용된다고 기록하지 않는다.
3. 8×8부터 1×1까지의 텍셀 수를 계산한다. **풀이:** 64+16+4+1=85이다. 원본 대비 21 텍셀이 추가된다. 이 숫자는 RGBA8 바이트 수로 바꿀 때 4를 곱하지만 드라이버 할당량과는 구분한다.

설명과 예제 작성에 AI를 활용했다.

## 이어 읽기

[전체 글 목차](/writing/notion-study-reading-order/) · 다음 글: [Local·World·View·Clip·NDC·Screen 좌표를 구분하기](/writing/local-world-clip-ndc-screen/)
