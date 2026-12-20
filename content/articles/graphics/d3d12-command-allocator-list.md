---
title: "Direct3D 12 · CommandAllocator와 CommandList"
description: "명령을 기록하기 직전에 Reset() 함수가 연달아 두 번 호출된다. 명령 할당자와 명령 리스트는 각각 무엇을 저장하고 언제 다시 사용할 수 있을까?"
slug: "d3d12-command-allocator-list"
date: "2026-12-20"
dateBasis: "authored"
topic: "graphics"
kind: "note"
tags: ["Direct3D 12","C++"]
project: "d3d12-renderer"
series: "d3d12-concepts"
order: 4
draft: false
---

[HelloWindow](/writing/hellowindow/)에서 명령을 기록하기 직전에 Reset() 함수가 두 번 연속으로 호출된다. 그때마다 앞에 붙는 변수명이 다르다.

```cpp
ThrowIfFailed(m_commandAllocator->Reset());
ThrowIfFailed(m_commandList->Reset(m_commandAllocator.Get(), m_pipelineState.Get()));
```

여기서 HelloWindow는 PSO를 생성하지 않았기 때문에 m_pipelineState.Get()의 반환값은 nullptr이다.

명령 할당자를 초기화했다면 거기에 기록하던 명령 리스트도 같이 초기화된 걸까? 우선 두 객체를 생성하는 부분부터 살펴보자.

## 1. 명령 할당자와 명령 리스트

명령 할당자(ID3D12CommandAllocator)는 GPU가 실행할 명령을 기록하는 데 사용할 메모리를 관리한다. 명령 리스트(ID3D12GraphicsCommandList)는 그리기나 복사 등의 명령을 기록할 때 사용하는 인터페이스이다.

[직접 구현한 렌더러](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L247-L257)에서도 디바이스를 통해 명령 할당자를 먼저 생성해 둔 뒤 명령 리스트를 생성한다.

```cpp
const HRESULT commandListHr = m_device->CreateCommandList(
    0,
    D3D12_COMMAND_LIST_TYPE_DIRECT,
    m_commandAllocator.Get(),
    nullptr,
    IID_PPV_ARGS(&m_commandList)
);
```

세 번째 인자에 앞서 생성한 명령 할당자를 넘겨준다. 네 번째 인자는 기록을 시작할 때 사용할 PSO이다. 여기서는 nullptr을 넘기고 실제로 그리기 명령을 기록할 때 PSO를 지정한다.

### 1-1. 생성하자마자 Close()하는 이유

해당 코드의 바로 다음 부분을 보면 아무 명령도 기록하지 않은 채 m_commandList의 Close()를 호출한다.

CreateCommandList()로 생성한 직후에는 이미 기록할 수 있는 상태이다. 그런데 첫 프레임부터 Render() 함수의 시작 부분에서 명령 리스트를 Reset()하도록 구현해 두었다. Reset()은 닫혀 있는 명령 리스트에 호출해야 하기 때문에 여기서 미리 닫아 주었다.

## 2. 두 Reset()의 차이

[Render()의 시작 부분](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L294-L300)으로 넘어가 보자.

```cpp
HRESULT commandAllocatorResetHr = m_commandAllocator->Reset();
if (FAILED(commandAllocatorResetHr)) return false;

HRESULT commandListResetHr = m_commandList->Reset(
    m_commandAllocator.Get(), m_pipelineState.Get());
if (FAILED(commandListResetHr)) return false;
```

- [명령 할당자의 Reset()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12commandallocator-reset)은 기존에 명령을 기록하는 데 사용했던 메모리를 재사용할 수 있도록 한다.
- [명령 리스트의 Reset()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12graphicscommandlist-reset)은 어느 할당자를 사용하고 어떤 PSO로 시작할지 지정한 뒤 다시 기록할 수 있는 상태로 만든다.

첫 번째 호출만으로는 닫아 두었던 명령 리스트가 열리지 않는다. 반대로 두 번째 호출만으로는 이전에 명령을 기록해 둔 할당자의 메모리가 초기화되지 않는다.

## 3. ResourceBarrier()도 기록하는 명령이다

현재 백 버퍼를 렌더 타깃으로 사용하기 위해 아래와 같이 상태 전환을 기록한다.

```cpp
barrier.Transition.StateBefore = D3D12_RESOURCE_STATE_PRESENT;
barrier.Transition.StateAfter = D3D12_RESOURCE_STATE_RENDER_TARGET;
m_commandList->ResourceBarrier(1, &barrier);
```

이후 배경색을 칠하고 삼각형을 그린 뒤에는 StateBefore와 StateAfter를 반대로 지정해 ResourceBarrier()를 한 번 더 호출한다.

여기서 첫 번째 호출 직후 CPU가 GPU의 상태 전환 완료를 기다리는 부분은 없다. [상태 전환](https://learn.microsoft.com/en-us/windows/win32/direct3d12/using-resource-barriers-to-synchronize-resource-states-in-direct3d-12)을 포함해 그리기에 필요한 명령을 차례대로 기록해 두고 Close()를 호출한 뒤 큐에 제출하기 때문이다.

## 4. 할당자가 한 개 더 있다면

0번 할당자를 사용해 명령을 기록하고 Close()한 뒤 큐에 제출했다고 가정하자. GPU가 이 명령을 실행하고 있는 도중에 CPU가 다음 명령을 기록하고 싶다.

이때 0번 할당자를 Reset()하면 GPU가 아직 사용하는 메모리에 새로운 명령을 덮어쓸 수 있다. 반면 준비된 1번 할당자가 있다면 같은 명령 리스트의 Reset()에 이 할당자를 넘겨 다음 기록을 시작할 수 있다.

그렇다면 다시 0번 할당자를 사용해야 할 때는 어떻게 해야 할까? 이때 [펜스](/writing/d3d12-fence/)를 이용해 0번 할당자에 기록한 명령의 실행이 끝났는지를 확인한다.

---

렌더러 코드를 바탕으로 예제와 설명을 정리하는 데 AI의 도움을 받았다.

[← D3D12 Renderer](/portfolio/d3d12-renderer/#concepts)
