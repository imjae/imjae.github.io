---
title: "D3D12HelloWorld_03_HelloFrameBuffering"
description: "앞서 HelloTriangle에서는 명령 할당자가 하나였다. 이번에는 왜 두 개가 필요한지 MoveToNextFrame() 함수에서 비교하는 펜스 값을 따라가며 살펴보자."
slug: "helloframebuffering"
date: "2026-11-23"
dateBasis: "notion"
updated: "2026-12-20"
topic: "graphics"
kind: "note"
tags: ["Direct3D 12"]
project: "d3d12-renderer"
series: "d3d12-hello-world"
order: 3
draft: false
---

## 서론

앞서 [HelloTriangle](/writing/hellotriangle/)에서 삼각형을 화면에 출력하는 과정까지 살펴보았다. 이번 HelloFrameBuffering의 경우에도 화면에 출력되는 건 똑같은 삼각형 하나이다.

그렇다면 어떤 부분이 달라진 걸까? HelloTriangle의 OnRender() 함수 마지막 부분을 다시 확인해 보자.

```cpp
ThrowIfFailed(m_swapChain->Present(1, 0));

WaitForPreviousFrame();
```

삼각형을 그릴 때마다 WaitForPreviousFrame() 함수를 호출해 GPU가 해당 작업을 끝낼 때까지 기다렸다. 그런데 스왑 체인을 생성할 때 백 버퍼를 두 개로 설정해 두지 않았던가? 0번 백 버퍼에 삼각형을 그리고 있는 동안 CPU는 1번 백 버퍼에 그릴 명령을 미리 기록해 두면 될 것 같다.

여기서 한 가지 더 생각해야 할 부분이 있다. **다음 프레임에도 같은 명령 할당자를 Reset()해서 사용해도 될까?** 이 부분에 유의해 해당 프로젝트를 분석해 보자.

## 0. 개요 및 용어 정리

[D3D12HelloFrameBuffering.h](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/Samples/Desktop/D3D12HelloWorld/src/HelloFrameBuffering/D3D12HelloFrameBuffering.h) 파일부터 확인해 보자. 이전 프로젝트와 비교하기 위해 관련 있는 변수들만 가져왔다.

```cpp
static const UINT FrameCount = 2;

ComPtr<ID3D12Resource> m_renderTargets[FrameCount];
ComPtr<ID3D12CommandAllocator> m_commandAllocators[FrameCount];
ComPtr<ID3D12GraphicsCommandList> m_commandList;

UINT m_frameIndex;
HANDLE m_fenceEvent;
ComPtr<ID3D12Fence> m_fence;
UINT64 m_fenceValues[FrameCount];
```

| 객체 또는 값 | 2편 | 3편 |
| --- | --- | --- |
| 백 버퍼 | 2개 | 2개 |
| 명령 할당자 | 1개 | 2개 |
| 명령 리스트 | 1개 | 1개 |
| 펜스 객체 | 1개 | 1개 |
| CPU가 보관하는 펜스 값 | 1개 | 2개 |

추가로 생성하는 객체는 명령 할당자이다. m_fenceValues의 경우 자료형을 보면 UINT64이다. 펜스 객체 하나에 기록될 값을 백 버퍼별로 하나씩 기억해 두기 위한 배열이다.

해당 프로젝트에서는 m_frameIndex 값 하나로 렌더 타깃, 명령 할당자, 펜스 값 세 가지를 찾아간다. 이 값은 스왑 체인에서 가져오는 현재 백 버퍼의 인덱스이다. 프레임을 100번 그려도 이 예제에서 받을 수 있는 값은 0 또는 1이다.

## 1. OnInit()

이전 프로젝트와 마찬가지로 LoadPipeline(), LoadAssets() 함수를 차례대로 호출한다.

### 1-1. LoadPipeline()

스왑 체인과 RTV 디스크립터 힙을 생성하는 부분까지는 HelloTriangle과 같다. 달라진 부분은 [백 버퍼별로 RTV를 생성하는 반복문](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/Samples/Desktop/D3D12HelloWorld/src/HelloFrameBuffering/D3D12HelloFrameBuffering.cpp#L125-L139) 안에 있다.

```cpp
ThrowIfFailed(m_device->CreateCommandAllocator(
    D3D12_COMMAND_LIST_TYPE_DIRECT,
    IID_PPV_ARGS(&m_commandAllocators[n])));
```

이전에는 반복문을 빠져나와 명령 할당자 한 개를 생성했다. 이번에는 반복문 안에서 생성하기 때문에 n이 0일 때 하나, 1일 때 하나, 총 두 개를 생성한다.

0번 명령 할당자에 기록한 내용을 아직 GPU가 사용 중이라면 0번 할당자를 Reset()할 수 없다. 이때 1번 명령 할당자가 준비되어 있다면 이쪽에 다음 명령을 기록할 수 있다.

### 1-2. LoadAssets()

#### 1-2-1. 명령 리스트 생성

```cpp
ThrowIfFailed(m_device->CreateCommandList(
    0, D3D12_COMMAND_LIST_TYPE_DIRECT,
    m_commandAllocators[m_frameIndex].Get(),
    m_pipelineState.Get(), IID_PPV_ARGS(&m_commandList)));
```

세 번째 인자에 현재 백 버퍼 인덱스에 해당하는 명령 할당자를 넘겨준다. 명령 리스트는 한 개만 생성한다. 다음 프레임에 명령 리스트를 Reset()할 때 이번에 사용할 명령 할당자를 다시 지정할 수 있기 때문이다.

루트 시그니처, PSO, 정점 버퍼를 생성하는 과정은 HelloTriangle과 같다.

#### 1-2-2. 펜스 생성과 WaitForGpu()

생성자의 초기화 목록에 `m_fenceValues{}`가 추가되어 있다. 따라서 처음에는 배열의 두 값이 모두 0이다. 설명을 위해 처음 얻어 온 m_frameIndex가 0이라고 가정하자.

```cpp
ThrowIfFailed(m_device->CreateFence(
    m_fenceValues[m_frameIndex],
    D3D12_FENCE_FLAG_NONE, IID_PPV_ARGS(&m_fence)));
m_fenceValues[m_frameIndex]++;
```

0을 초기값으로 펜스 객체를 생성한 후 m_fenceValues[0]을 1 증가시킨다. 이때 펜스 객체의 GetCompletedValue()를 호출하면 1이 반환될까?

여기서 증가시킨 건 CPU가 가지고 있는 배열의 원소이다. 아직 명령 큐에 Signal을 요청한 적이 없다. 이벤트 핸들을 생성한 뒤 호출하는 [WaitForGpu() 함수](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/Samples/Desktop/D3D12HelloWorld/src/HelloFrameBuffering/D3D12HelloFrameBuffering.cpp#L320-L331)를 확인해 보자.

```cpp
ThrowIfFailed(m_commandQueue->Signal(
    m_fence.Get(), m_fenceValues[m_frameIndex]));

ThrowIfFailed(m_fence->SetEventOnCompletion(
    m_fenceValues[m_frameIndex], m_fenceEvent));
WaitForSingleObjectEx(m_fenceEvent, INFINITE, FALSE);

m_fenceValues[m_frameIndex]++;
```

1. 명령 큐에서 해당 순서까지 실행되면 펜스 값이 1이 되도록 Signal을 요청한다.
2. 완료 값이 1 이상이 되면 m_fenceEvent가 신호 상태가 되도록 설정한 뒤 해당 이벤트를 기다린다.
3. 대기에서 빠져나오면 m_fenceValues[0]을 한 번 더 증가시킨다.

결과적으로 첫 OnRender() 함수에 들어갈 때 CPU가 가지고 있는 배열은 `[2, 0]`이고 펜스의 완료 값은 1이다. 아래에서 첫 번째 프레임의 Signal 값이 2부터 시작하는 이유가 이 때문이다.

## 2. OnUpdate()

해당 프로젝트도 OnUpdate()는 비어 있다. 위치나 색을 매 프레임 바꾸지 않으므로 처음 생성한 정점 버퍼를 그대로 사용한다.

## 3. OnRender()

### 3-1. PopulateCommandList()

```cpp
ThrowIfFailed(m_commandAllocators[m_frameIndex]->Reset());
ThrowIfFailed(m_commandList->Reset(
    m_commandAllocators[m_frameIndex].Get(), m_pipelineState.Get()));
```

첫 번째 줄에서 이번에 사용할 명령 할당자를 초기화하고 두 번째 줄에서 해당 할당자를 명령 리스트에 넘겨준다.

여기서 [명령 리스트의 Reset()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12graphicscommandlist-reset)과 [명령 할당자의 Reset()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12commandallocator-reset)은 호출할 수 있는 시점이 다르다. 명령 리스트는 Close()한 뒤 제출한 명령을 GPU가 실행 중이어도 다시 기록할 수 있다. 반면 할당자는 거기에 기록해 두었던 명령의 실행이 끝나야 초기화할 수 있다.

이후 현재 백 버퍼의 상태를 전환하고 그리기 명령을 기록하는 부분은 이전과 같다. 삼각형을 그리는 함수도 여전히 `DrawInstanced(3, 1, 0, 0)`이다.

### 3-2. ExecuteCommandLists()와 Present()

완성된 명령 리스트를 큐에 넘기고 Present() 함수를 호출한다. 이제 서론에서 살펴본 WaitForPreviousFrame() 함수 자리에 MoveToNextFrame() 함수가 들어가 있다.

### 3-3. MoveToNextFrame()

[해당 함수](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/Samples/Desktop/D3D12HelloWorld/src/HelloFrameBuffering/D3D12HelloFrameBuffering.cpp#L334-L352)를 세 부분으로 나누어서 살펴보자.

#### 3-3-1. 방금 제출한 프레임의 펜스 값

```cpp
const UINT64 currentFenceValue = m_fenceValues[m_frameIndex];
ThrowIfFailed(m_commandQueue->Signal(m_fence.Get(), currentFenceValue));
```

현재 m_frameIndex는 0이다. 따라서 currentFenceValue에는 2가 들어간다. 0번 할당자를 다시 사용하려면 펜스의 완료 값이 2 이상인지 확인해야 한다.

#### 3-3-2. 다음 프레임에서 사용할 명령 할당자

```cpp
m_frameIndex = m_swapChain->GetCurrentBackBufferIndex();

if (m_fence->GetCompletedValue() < m_fenceValues[m_frameIndex])
{
    ThrowIfFailed(m_fence->SetEventOnCompletion(
        m_fenceValues[m_frameIndex], m_fenceEvent));
    WaitForSingleObjectEx(m_fenceEvent, INFINITE, FALSE);
}
```

여기서 m_frameIndex를 새로 받아 왔다는 점에 유의하자. 1번 백 버퍼를 사용하게 되었다면 비교 대상은 m_fenceValues[1]이다. 조금 전에 Signal()에 넘긴 값 2는 m_fenceValues[0]에 그대로 남아 있다.

1번 할당자는 아직 사용한 적이 없으므로 배열에 0이 들어 있다. 펜스의 완료 값이 아직 1이더라도 0보다 작을 수는 없다. 따라서 대기하는 부분을 건너뛴다.

#### 3-3-3. 다음에 Signal할 값

```cpp
m_fenceValues[m_frameIndex] = currentFenceValue + 1;
```

m_fenceValues[1]에 3이 들어간다. 여기서 m_fenceValues[1] 자체를 1 증가시켰다면 0에서 1이 되었을 것이다. 1은 초기화할 때 이미 완료된 값이다. 이 값을 다시 사용하면 나중에 1번 할당자를 사용한 명령이 끝났는지 구분할 수 없게 된다.

### 3-4. 세 번째 프레임까지 따라가 보자

백 버퍼를 0, 1, 0 순서로 받아 온다고 가정하자. 매 프레임마다 어느 값을 큐에 요청하고 어느 값이 완료되었는지 확인하는지 정리해 보자. 마지막 열은 MoveToNextFrame()에서 빠져나올 때의 m_fenceValues이다.

| 현재 버퍼와 Signal 값 | 다음 할당자와 확인할 값 | 갱신한 배열 |
| --- | --- | --- |
| 0번, 2 | 1번, 0 | [2, 3] |
| 1번, 3 | 0번, 2 | [4, 3] |
| 0번, 4 | 1번, 3 | [4, 5] |

두 번째 줄에서 잠깐 멈춰 보자. 1번 백 버퍼에 그리기 위한 명령을 제출했고 3으로 Signal을 요청했다. 이제 다음 프레임에 0번 할당자를 사용하고자 한다.

이때 GetCompletedValue()가 1이라면 어떻게 될까? 0번 할당자의 작업이 끝났다는 걸 확인하기 위해 2까지 기다린다. 이미 2라면 바로 빠져나온다. 두 경우 모두 방금 요청한 3까지 기다릴 필요가 없다.

[직접 구현 중인 렌더러](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L294-L358)의 경우 아직 명령 할당자가 한 개이다. Render() 마지막에 WaitForGPU()를 호출하는 이유도 이와 연결해서 생각해 볼 수 있다.

## 4. OnDestroy()

종료할 때는 다음 프레임을 준비할 필요가 없다. 대신 명령 큐에 넣어 둔 작업이 모두 끝나야 정점 버퍼와 렌더 타깃 등의 리소스를 정리할 수 있다. 따라서 LoadAssets()에서 살펴봤던 WaitForGpu()를 한 번 더 호출한 뒤 CloseHandle()로 펜스 이벤트 핸들을 닫아 준다.

예제 코드는 Microsoft의 [D3D12HelloFrameBuffering.cpp](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/Samples/Desktop/D3D12HelloWorld/src/HelloFrameBuffering/D3D12HelloFrameBuffering.cpp)와 헤더에서 해당 부분만 발췌했다. [Microsoft · MIT License](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/LICENSE)

---

노션에 작성한 목차를 바탕으로 Microsoft 샘플을 분석하고 본문을 작성하는 데 AI의 도움을 받았다.

[← D3D12 Renderer](/portfolio/d3d12-renderer/#samples)
