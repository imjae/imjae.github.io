---
title: "Direct3D 12 · Vertex Buffer와 Index Buffer"
description: "사각형을 이루는 두 삼각형 중 두 번째 삼각형만 그리려면 DrawIndexedInstanced() 함수의 어느 인자를 바꿔 주어야 할까? 정점 배열과 인덱스 배열부터 확인해 보자."
slug: "d3d12-vertex-index-buffer"
date: "2026-12-20"
dateBasis: "authored"
topic: "graphics"
kind: "note"
tags: ["Direct3D 12","C++"]
project: "d3d12-renderer"
series: "d3d12-concepts"
order: 8
draft: false
---

[HelloTriangle](/writing/hellotriangle/)에서 DrawInstanced()에 3을 넘겨주었을 때는 삼각형 하나가 그려졌다. 이번에는 삼각형 두 개로 사각형을 그리고자 한다.

사각형을 구성하는 점은 네 개인데 DrawIndexedInstanced()의 첫 번째 인자에는 6이 들어가 있다. 그리고 이 값이 6이라면 두 번째 삼각형만 따로 그려 보고 싶을 때는 어떤 인자를 바꿔 주어야 할까?

## 1. 정점 버퍼에 들어 있는 데이터

[RectangleVertices 배열](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L165-L170)을 확인해 보자. 정점 하나에 위치와 색이 들어 있고 위치는 float 세 개, 색은 float 네 개로 정의되어 있다. 따라서 정점 한 개의 크기는 28바이트이다.

| 인덱스 | 정점 | 버퍼 시작점에서의 거리 |
| --- | --- | --- |
| 0 | 왼쪽 위 | 0바이트 |
| 1 | 왼쪽 아래 | 28바이트 |
| 2 | 오른쪽 아래 | 56바이트 |
| 3 | 오른쪽 위 | 84바이트 |

버퍼에 112바이트를 준비하고 네 정점을 순서대로 넣는다. 그런데 이 버퍼를 처음부터 순서대로 읽어 삼각형 두 개를 만들려고 하면 첫 세 개를 읽은 뒤 정점이 한 개밖에 남지 않는다.

그래서 어떤 정점을 몇 번째에 사용할지 따로 적어 두기로 한다.

## 2. 인덱스 버퍼에 들어 있는 데이터

```cpp
const std::uint16_t RectangleIndices[] = {
    0, 2, 1,
    0, 3, 2
};
```

첫 번째 삼각형은 0, 2, 1번 정점을 가져와 그리고 두 번째 삼각형은 0, 3, 2번 정점을 가져와 그린다. 여기서 0과 2가 두 번씩 등장한다. 같은 위치와 색을 가진 정점을 공유하기 때문이다.

그렇다면 위치만 같고 색이 다른 경우에도 같은 번호를 적어 줄 수 있을까? 현재 Vertex 구조체에서는 위치와 색이 같이 들어 있다. 따라서 왼쪽 위 점을 한 삼각형에서는 빨간색으로, 다른 삼각형에서는 노란색으로 사용하려면 같은 위치에 색을 다르게 지정한 정점을 하나 더 준비해야 한다.

## 3. Map()과 Unmap()

[인덱스 버퍼를 채우는 부분](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L215-L245)을 살펴보자. 정점 버퍼의 리소스 설정을 복사하고 Width만 sizeof(RectangleIndices)로 구한 값으로 변경한다. 두 버퍼 모두 업로드 힙에 생성하기 때문에 CPU에서 Map()으로 접근할 수 있다.

```cpp
void* mappedIndexData = nullptr;
const HRESULT indexMapHr = m_indexBuffer->Map(0, &readRange, &mappedIndexData);
if (FAILED(indexMapHr)) return false;

std::memcpy(mappedIndexData, RectangleIndices, indexBufferSize);

const D3D12_RANGE indexWrittenRange{ 0, indexBufferSize };
m_indexBuffer->Unmap(0, &indexWrittenRange);
```

여기서 [Map()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12resource-map)의 두 번째 인자인 readRange에는 앞에서 설정해 둔 `{ 0, 0 }`을 넘겨주었다. CPU가 버퍼에 원래 있던 내용을 읽을 일이 없고 배열의 내용을 써 주기만 하면 되기 때문이다.

반면 [Unmap()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12resource-unmap)의 두 번째 인자에는 CPU에서 수정한 범위를 넘긴다. 2바이트짜리 인덱스 여섯 개를 복사했으므로 범위는 `[0, 12)`이다. 마지막 바이트의 위치는 11이다.

## 4. 버퍼 뷰

[정점 버퍼 뷰](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/ns-d3d12-d3d12_vertex_buffer_view)와 [인덱스 버퍼 뷰](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/ns-d3d12-d3d12_index_buffer_view)를 비교해 보자.

| 항목 | 정점 버퍼 뷰 | 인덱스 버퍼 뷰 |
| --- | --- | --- |
| BufferLocation | 정점 버퍼의 GPU 시작 주소 | 인덱스 버퍼의 GPU 시작 주소 |
| SizeInBytes | 112 | 12 |
| 원소 한 개를 읽는 기준 | StrideInBytes에 28 | Format에 R16_UINT |

Map()을 통해 받아 온 주소는 CPU에서 memcpy()를 하기 위해 사용했다. BufferLocation에는 GetGPUVirtualAddress()를 호출해서 얻은 GPU 가상 주소가 들어간다.

## 5. 두 번째 삼각형만 그리기

[Render()에서 그리기 명령을 기록하는 부분](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L338-L341)이다.

```cpp
m_commandList->IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
m_commandList->IASetVertexBuffers(0, 1, &m_vertexBufferView);
m_commandList->IASetIndexBuffer(&m_indexBufferView);
m_commandList->DrawIndexedInstanced(6, 1, 0, 0, 0);
```

이제 서론에서 이야기했던 두 번째 삼각형만 그리는 경우를 생각해 보자. 비교용 빌드에서 버퍼 뷰는 그대로 두고 마지막 줄만 아래와 같이 바꿔 보았다.

```cpp
m_commandList->DrawIndexedInstanced(3, 1, 3, 0, 0);
```

첫 번째 인자에 3을 넘겨주었기 때문에 인덱스 세 개를 읽는다. 세 번째 인자인 StartIndexLocation에도 3을 넘겨주었기 때문에 0번부터 세어서 3번 원소부터 읽는다. 이 위치는 3바이트 떨어진 곳일까?

현재 인덱스 하나의 크기는 2바이트이므로 6바이트 떨어져 있는 위치가 된다. 여기서부터 세 개를 읽어 보자.

| 배열 위치 | 정점 번호 | 모서리 |
| --- | --- | --- |
| 3번 | 0 | 왼쪽 위 |
| 4번 | 3 | 오른쪽 위 |
| 5번 | 2 | 오른쪽 아래 |

| 인덱스 여섯 개 | 3번부터 세 개 |
| --- | --- |
| ![두 삼각형을 모두 그린 사각형](/media/d3d12-renderer-triangle-index-buffer/diagonal-02.png) | ![오른쪽 위 삼각형만 남은 화면](/media/d3d12-vertex-index-buffer/second-triangle.png) |

오른쪽 그림을 보면 왼쪽 위, 오른쪽 위, 오른쪽 아래를 잇는 삼각형 하나만 그려졌다. [네 번째 인자 BaseVertexLocation](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12graphicscommandlist-drawindexedinstanced)은 이렇게 읽은 0, 3, 2 각각에 더해 줄 값이다. 여기서는 0이므로 그대로 사용한다.

앞에서는 같은 인덱스 버퍼에서 읽을 범위를 바꾸었다. [사각형의 대각선을 바꿔 본 개발 기록](/writing/d3d12-renderer-triangle-index-buffer/)에서는 반대로 읽을 범위는 그대로 두고 배열에 저장된 값만 바꾸었다. 두 경우를 비교해 보면 인덱스가 저장된 위치와 거기에 적힌 정점 번호가 어떻게 다른지 알 수 있다.

---

렌더러 코드를 바탕으로 예제와 설명을 정리하고 비교 화면을 캡처하는 데 AI의 도움을 받았다.

[← D3D12 Renderer](/portfolio/d3d12-renderer/#concepts)
