---
title: "Direct3D 12 · SwapChain과 Render Target View"
description: "백 버퍼를 두 개 생성했다면 어느 쪽에 배경색을 칠해 주어야 할까? GetBuffer()로 얻어 온 리소스와 RTV 힙의 각 자리가 어떻게 연결되는지 살펴보자."
slug: "d3d12-swap-chain-rtv"
date: "2026-12-20"
dateBasis: "authored"
topic: "graphics"
kind: "note"
tags: ["Direct3D 12","C++"]
project: "d3d12-renderer"
series: "d3d12-concepts"
order: 3
draft: false
---

[스왑 체인을 생성하는 코드](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L40-L88)를 보면 BufferCount에 2를 대입한다. 그리고 바로 아래에서 RTV용 디스크립터 힙을 생성할 때도 디스크립터의 개수를 2로 지정한다.

백 버퍼 두 개를 이미 만들어 두었는데 왜 또 두 자리를 준비해야 하는 걸까? 먼저 백 버퍼를 가져오는 부분부터 살펴보자.

## 1. SwapChain과 백 버퍼

현재 렌더러에서 스왑 체인의 픽셀 형식은 DXGI_FORMAT_R8G8B8A8_UNORM이고 SwapEffect에는 DXGI_SWAP_EFFECT_FLIP_DISCARD를 지정했다. 매 프레임 현재 백 버퍼를 배경색으로 지우고 그 위에 사각형을 그린다. 그림이 완성되면 Present()를 호출해 화면에 표시하도록 요청한다.

```cpp
HRESULT getBufferHr = m_swapChain->GetBuffer(
    i, IID_PPV_ARGS(&m_backBuffers[i]));
```

GetBuffer()에 0을 넘겨주면 스왑 체인의 0번 버퍼를 얻어 m_backBuffers[0]에 담는다. 이때 동일한 크기의 이미지가 한 장 더 복사되는 걸까? m_backBuffers의 자료형은 ComPtr<ID3D12Resource>의 배열이다. 스왑 체인이 가지고 있던 버퍼를 가리키는 인터페이스 포인터를 받아 온 것이다.

## 2. Render Target View

이제 바로 다음 줄을 확인해 보자.

```cpp
m_device->CreateRenderTargetView(m_backBuffers[i].Get(), nullptr, rtvHandle);
rtvHandle.ptr += m_rtvDescriptorSize;
```

첫 번째 인자는 조금 전에 가져온 백 버퍼이다. 두 번째에는 뷰를 어떤 형식으로 만들지 적은 구조체의 주소를 넘겨준다. 여기서는 nullptr을 전달해 해당 리소스의 기본 설정을 사용한다.

그리고 세 번째 인자가 [렌더 타깃 뷰를 기록할 위치](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12device-createrendertargetview)이다. 첫 번째 반복에서는 힙의 시작 위치에 0번 백 버퍼를 렌더 타깃으로 사용할 때 필요한 정보를 기록한다.

| 백 버퍼 | RTV 힙에 기록할 위치 |
| --- | --- |
| m_backBuffers[0] | 힙의 시작 위치 |
| m_backBuffers[1] | 시작 위치 + m_rtvDescriptorSize |

백 버퍼는 색이 저장되는 리소스이고 RTV는 해당 리소스를 렌더 타깃으로 사용할 수 있도록 정의한 뷰이다. 처음에 두 자리를 준비한 이유는 백 버퍼마다 하나씩 뷰를 미리 만들어 두기 위해서이다.

## 3. 두 번째 RTV의 위치

그런데 왜 rtvHandle.ptr을 1 증가시키지 않고 m_rtvDescriptorSize만큼 더했을까?

```cpp
m_rtvDescriptorSize = m_device->GetDescriptorHandleIncrementSize(
    D3D12_DESCRIPTOR_HEAP_TYPE_RTV);
```

여기서 구하려는 건 [같은 힙에서 다음 디스크립터까지의 간격](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12device-getdescriptorhandleincrementsize)이다. 백 버퍼의 픽셀 하나가 4바이트라는 정보로 이 간격을 계산할 수는 없다. 사용할 힙의 종류를 디바이스에 알려 주고 그 값을 받아 온다.

## 4. 이번 프레임에 사용할 RTV

[Render() 함수](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L302-L316)에서는 매번 처음 위치에서부터 다시 계산한다.

```cpp
D3D12_CPU_DESCRIPTOR_HANDLE rtvHandle =
    m_rtvHeap->GetCPUDescriptorHandleForHeapStart();
rtvHandle.ptr += frameIndex * m_rtvDescriptorSize;
```

예를 들어 GetCurrentBackBufferIndex()에서 1을 받아 왔다면 상태를 전환할 리소스는 m_backBuffers[1]이고, 배경색을 칠할 때 사용할 핸들은 힙의 두 번째 RTV를 가리키게 된다.

ClearRenderTargetView()에는 이 핸들과 배경색을 전달한다. OMSetRenderTargets()에도 같은 RTV를 지정해 준다. 앞의 호출은 지정한 색으로 지우는 명령을 기록하는 것이고, 뒤의 호출은 이후 그리기 명령에서 어느 렌더 타깃에 색을 쓸지 정하는 것이다.

---

렌더러 코드를 바탕으로 예제와 설명을 정리하는 데 AI의 도움을 받았다.

[← D3D12 Renderer](/portfolio/d3d12-renderer/#concepts)
