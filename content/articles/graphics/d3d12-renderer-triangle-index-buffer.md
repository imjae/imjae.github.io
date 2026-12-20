---
title: "D3D12 Renderer · 첫 삼각형과 인덱스 버퍼로 그린 사각형"
description: "삼각형 두 개가 공유하는 정점을 인덱스 버퍼로 연결합니다. 정점 네 개의 위치와 색을 그대로 두고 대각선만 바꾸면 사각형 가운데 색이 어떻게 달라지는지 비교합니다."
slug: "d3d12-renderer-triangle-index-buffer"
date: "2026-12-08"
dateBasis: "commit"
updated: "2026-12-20"
topic: "graphics"
kind: "devlog"
tags: ["Direct3D 12", "C++", "HLSL"]
project: "d3d12-renderer"
draft: false
---

두 사각형 모두 왼쪽 위는 빨간색, 오른쪽 아래는 파란색입니다. 나머지 두 꼭짓점은 초록색입니다. 그런데 사각형 가운데를 보면 왼쪽은 보라색이고 오른쪽은 초록색입니다.

| 원본 · 대각선 0–2 | 비교 · 대각선 1–3 |
| --- | --- |
| ![왼쪽 위의 빨간색에서 오른쪽 아래의 파란색으로 이어지는 보라색 대각선](/media/d3d12-renderer-triangle-index-buffer/diagonal-02.png) | ![왼쪽 아래와 오른쪽 위의 초록색을 잇는 대각선이 가운데를 지나는 사각형](/media/d3d12-renderer-triangle-index-buffer/diagonal-13.png) |

정점 버퍼와 셰이더는 그대로 두고 **인덱스 배열만 바꿨습니다.** 정점을 연결하는 순서가 색에 어떤 영향을 주는지 삼각형 하나부터 살펴봅니다.

## 정점 세 개로 그린 첫 삼각형

![파란 배경 위에 위쪽은 빨간색, 왼쪽 아래는 파란색, 오른쪽 아래는 초록색인 삼각형](/media/d3d12-renderer-triangle-index-buffer/triangle.png)

[첫 삼각형의 정점 배열](https://github.com/imjae/d3d12-renderer/blob/5f0b3928d57f5887e8421f2402c8e1a1224f158e/D3D12Renderer/D3D12Renderer.cpp#L163-L167)에는 세 꼭짓점의 위치와 색만 들어 있습니다.

```cpp
const Vertex TriangleVertices[] = {
    { {  0.0f,  0.5f, 0.0f }, { 1.0f, 0.0f, 0.0f, 1.0f } },
    { {  0.5f, -0.5f, 0.0f }, { 0.0f, 1.0f, 0.0f, 1.0f } },
    { { -0.5f, -0.5f, 0.0f }, { 0.0f, 0.0f, 1.0f, 1.0f } }
};
```

`Vertex` 한 개의 크기는 28바이트입니다. 앞의 12바이트는 위치(`XMFLOAT3`), 뒤의 16바이트는 색(`XMFLOAT4`)입니다. [입력 레이아웃](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L124-L137)에서 `offsetof`로 두 멤버의 시작 위치를 구해 HLSL의 `POSITION`, `COLOR`에 각각 연결합니다.

같은 정점 안에서 위치와 색을 찾을 때는 이 두 오프셋(0, 12)을 씁니다. 다음 정점으로 넘어갈 때는 정점 버퍼 뷰의 `StrideInBytes`에 지정한 `sizeof(Vertex)`만큼 이동합니다.

[셰이더 코드](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/shaders.hlsl)에서 정점 셰이더는 위치에 `w = 1`을 붙여 `SV_POSITION`으로 내보냅니다. 색은 그대로 넘깁니다.

```hlsl
VSOutput VSMain(VSInput input)
{
    VSOutput output;
    output.position = float4(input.position, 1.0f);
    output.color = input.color;
    return output;
}

float4 PSMain(VSOutput input) : SV_TARGET
{
    return input.color;
}
```

`PSMain`은 한 줄인데 삼각형 안쪽에는 여러 색이 보입니다. 래스터화 단계에서 세 꼭짓점의 색을 픽셀 위치에 따라 [보간](https://learn.microsoft.com/en-us/windows/win32/direct3dhlsl/dx-graphics-hlsl-struct#interpolation-modifiers-introduced-in-shader-model-4)하기 때문입니다. 예를 들어 밑변의 중점에서는 양 끝의 파란색과 초록색이 절반씩 섞입니다. 위쪽 꼭짓점에 가까워질수록 빨간색의 비중이 커집니다.

## 배경을 지운 뒤 삼각형을 그리는 순서

`Initialize`에서 컴파일된 두 셰이더와 입력 레이아웃, 루트 시그니처를 그래픽스 파이프라인 상태 객체(PSO)에 연결합니다. PSO의 `PrimitiveTopologyType`은 삼각형 계열인 `TRIANGLE`로 설정합니다.

[프레임을 기록하는 Render 함수](https://github.com/imjae/d3d12-renderer/blob/5f0b3928d57f5887e8421f2402c8e1a1224f158e/D3D12Renderer/D3D12Renderer.cpp#L259-L322)는 현재 백 버퍼를 `PRESENT`에서 `RENDER_TARGET` 상태로 전환합니다. 이 버퍼를 가리키는 렌더 타깃 뷰(RTV)를 찾아 파란색으로 지우고, 뷰포트와 시저 사각형을 백 버퍼 크기에 맞춥니다.

```cpp
m_commandList->OMSetRenderTargets(1, &rtvHandle, FALSE, nullptr);
m_commandList->IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
m_commandList->IASetVertexBuffers(0, 1, &m_vertexBufferView);
m_commandList->DrawInstanced(3, 1, 0, 0);
```

`TRIANGLELIST`는 입력을 세 개씩 묶어 독립된 삼각형을 만듭니다. 여기서는 정점 버퍼의 처음부터 세 개를 순서대로 읽으므로 삼각형이 하나 생깁니다.

그리기 명령 뒤에는 백 버퍼를 다시 `PRESENT`로 전환합니다. 명령 리스트를 닫아 큐에 제출하고 `Present(1, 0)`을 호출합니다. 현재는 백 버퍼 두 개에 명령 할당자 하나를 씁니다. 매 프레임 끝에서 `WaitForGPU`가 펜스 완료를 확인하므로 다음 프레임에 [명령 할당자를 재설정](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12commandallocator-reset)할 때는 GPU가 이전 명령의 실행을 마친 상태입니다.

## 사각형 하나에 정점 여섯 개가 들어간 이유

삼각형 두 개가 대각선을 공유하면 사각형이 됩니다. [처음 사각형을 그린 버전](https://github.com/imjae/d3d12-renderer/blob/74677d0966f7cc48d57a8dcb8dddcdfbe70ac856/D3D12Renderer/D3D12Renderer.cpp#L164-L171)은 두 삼각형의 정점을 배열에 차례로 기록합니다.

| 삼각형 | 정점 배열에 저장한 순서 |
| --- | --- |
| 왼쪽 아래 | **왼쪽 위** → 왼쪽 아래 → **오른쪽 아래** |
| 오른쪽 위 | **왼쪽 위** → 오른쪽 위 → **오른쪽 아래** |

왼쪽 위와 오른쪽 아래는 위치와 색이 모두 같은데 배열에 두 번씩 들어갑니다. 이 두 정점을 한 번씩만 저장하려면, 각 삼각형이 어느 정점을 읽을지 따로 지정해야 합니다.

이 단계의 [실제 호출](https://github.com/imjae/d3d12-renderer/blob/74677d0966f7cc48d57a8dcb8dddcdfbe70ac856/D3D12Renderer/D3D12Renderer.cpp#L306-L309)은 `DrawInstanced(6, 2, 0, 0)`입니다. 첫 번째 인수 `6`만으로 이미 삼각형 두 개가 만들어집니다. 두 번째 인수 `2`는 [인스턴스 수](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12graphicscommandlist-drawinstanced)입니다. 셰이더가 인스턴스별로 위치나 색을 바꾸지 않고 블렌딩도 꺼져 있어서, 같은 자리에 사각형을 두 번 그려도 한 개처럼 보입니다.

## 정점 네 개와 인덱스 여섯 개

[인덱스 버퍼를 추가한 버전](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L165-L245)은 정점 배열에 네 모서리만 남깁니다. x와 y는 각각 −0.5에서 0.5까지이고 z는 모두 0입니다. 왼쪽 위에서 시작해 아래 표의 순서로 정점에 번호를 붙입니다.

| 인덱스 | 위치 | 색 |
| --- | --- | --- |
| 0 | 왼쪽 위 | 빨강 |
| 1 | 왼쪽 아래 | 초록 |
| 2 | 오른쪽 아래 | 파랑 |
| 3 | 오른쪽 위 | 초록 |

```cpp
const std::uint16_t RectangleIndices[] = {
    0, 2, 1,
    0, 3, 2
};
```

첫 세 번호는 왼쪽 아래 삼각형을, 다음 세 번호는 오른쪽 위 삼각형을 구성합니다. 두 묶음에 모두 들어 있는 **0번과 2번**이 대각선의 양 끝입니다. 1번과 3번은 색이 같아도 위치가 다르므로 각각 별도의 정점이 필요합니다.

두 버퍼 모두 업로드 힙에 만들고 `Map`으로 얻은 주소에 배열을 복사한 뒤 `Unmap`합니다. [정점 버퍼 뷰](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/ns-d3d12-d3d12_vertex_buffer_view)에는 정점 사이의 간격을, [인덱스 버퍼 뷰](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/ns-d3d12-d3d12_index_buffer_view)에는 번호 하나를 읽을 형식을 지정합니다.

```cpp
m_indexBufferView.BufferLocation = m_indexBuffer->GetGPUVirtualAddress();
m_indexBufferView.SizeInBytes = indexBufferSize;
m_indexBufferView.Format = DXGI_FORMAT_R16_UINT;
```

`std::uint16_t` 한 개는 2바이트이므로 인덱스 여섯 개가 차지하는 공간은 12바이트입니다. 그리기 직전에는 정점 버퍼와 인덱스 버퍼를 함께 연결합니다.

```cpp
m_commandList->IASetVertexBuffers(0, 1, &m_vertexBufferView);
m_commandList->IASetIndexBuffer(&m_indexBufferView);
m_commandList->DrawIndexedInstanced(6, 1, 0, 0, 0);
```

[DrawIndexedInstanced](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12graphicscommandlist-drawindexedinstanced)의 첫 번째 인수에는 읽을 **인덱스 개수**인 `6`을 넣습니다. 인스턴스 수는 사각형 한 개에 맞춰 `1`로 지정합니다. 시작 인덱스, 각 번호에 더할 정점 오프셋, 시작 인스턴스는 모두 0입니다.

예를 들어 인덱스 배열의 두 번째 원소는 시작점에서 2바이트 떨어진 곳에 있습니다. 여기에 적힌 번호는 `2`입니다. 이 번호로 정점 버퍼의 시작점에서 `2 × 28 = 56`바이트 떨어진 오른쪽 아래의 파란 정점을 찾습니다.

정점 여섯 개를 저장할 때는 `6 × 28 = 168`바이트가 필요합니다. 인덱스를 쓰면 정점 112바이트에 인덱스 12바이트를 더해 124바이트가 됩니다. 이 44바이트 차이는 배열 크기를 기준으로 계산했습니다. GPU 리소스의 할당 단위와 정렬 비용은 제외했습니다.

## 대각선을 바꾸면 가운데 색이 달라지는 이유

정점 여섯 개를 쓴 버전과 인덱스 버퍼를 적용한 버전을 같은 960×540 크기로 렌더링했습니다. `Present` 직전에 복사한 두 백 버퍼의 RGBA 값은 모든 픽셀에서 일치했습니다.

두 버전에서 왼쪽 아래 삼각형을 그리는 순서는 조금 다릅니다. 이전 배열을 현재 번호로 읽으면 `0, 1, 2`이고 인덱스 배열은 `0, 2, 1`입니다. 정점 순서가 뒤집혀도 현재 PSO의 `CullMode`가 `D3D12_CULL_MODE_NONE`이라 앞면과 뒷면을 모두 그립니다. 두 삼각형이 공유하는 변도 여전히 0번과 2번을 잇습니다.

이번에는 두 삼각형이 **공유하는 변**을 바꿉니다. 글 첫머리의 비교용 화면은 별도 빌드에서 아래 인덱스 배열로 그린 결과입니다.

```cpp
const std::uint16_t RectangleIndices[] = {
    0, 3, 1,
    1, 3, 2
};
```

- **0과 2를 연결하면** 빨간색과 파란색을 잇는 변이 사각형 한가운데를 지납니다. 이 변의 중점에서는 두 색이 절반씩 섞여 보라색이 됩니다.
- **1과 3을 연결하면** 새로 생긴 변의 양 끝이 모두 초록색입니다. 변을 따라 어느 위치에서 보간해도 초록색입니다.

사각형 안의 각 픽셀은 자신을 포함하는 **삼각형의 세 정점**에서 색을 받습니다. 그래서 같은 네 모서리를 그대로 둬도, 어느 두 점을 공통 변으로 선택하느냐에 따라 안쪽의 색 분포가 달라집니다.

---

렌더러의 설계와 구현, 디버깅은 직접 진행하며 [Microsoft DirectX 샘플](https://github.com/microsoft/DirectX-Graphics-Samples/tree/master/Samples/Desktop/D3D12HelloWorld)을 참고합니다. 글 작성과 비교용 빌드, 백 버퍼 캡처에는 AI의 도움을 받았습니다.

[← D3D12 Renderer 개발 기록](/portfolio/d3d12-renderer/) · [공부 계획서](/writing/d3d12-renderer-study-plan/) · [HelloTriangle 샘플 분석](/writing/hellotriangle/)
