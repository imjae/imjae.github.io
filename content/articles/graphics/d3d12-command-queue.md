---
title: "Direct3D 12 · CommandQueue"
description: "그리기 명령은 명령 리스트에 기록하는데 스왑 체인을 생성할 때는 왜 명령 큐를 넘겨줄까? HelloWindow에서 명령을 기록하고 제출하는 과정을 따라가 보자."
slug: "d3d12-command-queue"
date: "2026-12-08"
dateBasis: "notion"
updated: "2026-12-20"
topic: "graphics"
kind: "note"
tags: ["Direct3D 12","C++"]
project: "d3d12-renderer"
series: "d3d12-concepts"
order: 2
draft: false
---

GPU가 실행할 명령 리스트를 제출하는 큐. Direct3D 12에서는 ID3D12CommandQueue 인터페이스로 다룬다.

[HelloWindow](/writing/hellowindow/)에서 배경색을 칠할 때 ClearRenderTargetView() 함수를 호출했다. 그런데 이 함수는 m_commandList에서 호출하고, 명령을 실행하도록 요청할 때는 m_commandQueue를 사용했다. 그러면 이 둘은 각각 어느 시점에 사용되는지 살펴보자.

## 1. 명령 큐 생성

[HelloTriangle의 LoadPipeline()](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/Samples/Desktop/D3D12HelloWorld/src/HelloTriangle/D3D12HelloTriangle.cpp#L80-L103)에서 디바이스를 생성한 바로 다음 부분이다.

```cpp
D3D12_COMMAND_QUEUE_DESC queueDesc = {};
queueDesc.Flags = D3D12_COMMAND_QUEUE_FLAG_NONE;
queueDesc.Type = D3D12_COMMAND_LIST_TYPE_DIRECT;

ThrowIfFailed(m_device->CreateCommandQueue(
    &queueDesc, IID_PPV_ARGS(&m_commandQueue)));
```

Type에 DIRECT를 넣어 주었다. 배경색을 칠하고 삼각형을 그리기 위한 명령 리스트를 이 큐에 제출한다.

| 종류 | 사용 예 |
| --- | --- |
| DIRECT | 렌더 타깃을 설정하고 삼각형을 그린다. |
| COMPUTE | 컴퓨트 셰이더를 실행한다. |
| COPY | 업로드 버퍼의 데이터를 다른 버퍼로 복사한다. |

복사할 데이터가 있다고 해서 반드시 COPY 큐를 별도로 생성해야 하는 건 아니다. DIRECT 큐에서도 복사 명령을 처리할 수 있다. 현재 렌더러에서는 DIRECT 큐 하나만 생성한다.

## 2. 스왑 체인을 생성할 때 명령 큐를 넘기는 이유

명령 리스트를 생성하기도 전에 m_commandQueue를 사용하는 부분이 있다.

```cpp
const HRESULT swapChainHr = factory->CreateSwapChainForHwnd(
    m_commandQueue.Get(),
    hwnd,
    &swapChainDesc,
    nullptr,
    nullptr,
    &swapChain
);
```

[CreateSwapChainForHwnd() 함수의 원형](https://learn.microsoft.com/en-us/windows/win32/api/dxgi1_2/nf-dxgi1_2-idxgifactory2-createswapchainforhwnd)을 보면 첫 번째 인자의 이름이 pDevice이다. 그런데 [렌더러 코드](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L52-L59)에서는 조금 전에 생성한 명령 큐를 넘겨주고 있다.

Direct3D 12의 경우 여기에 DIRECT 명령 큐를 전달하도록 되어 있다. 이후 스왑 체인의 Present()를 호출했을 때 표시할 백 버퍼와 관련된 작업은 이 큐에 제출한 그리기 작업과 순서가 맞아야 하기 때문이다.

## 3. 기록한 명령은 언제 제출되는가?

[Render() 함수의 마지막 부분](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L337-L357)을 확인해 보자.

```cpp
HRESULT commandListCloseHr = m_commandList->Close();
if (FAILED(commandListCloseHr)) return false;

ID3D12CommandList* lists[] = { m_commandList.Get() };

m_commandQueue->ExecuteCommandLists(1, lists);
```

ClearRenderTargetView()나 DrawIndexedInstanced()를 호출한 부분은 모두 Close() 이전이다. 여기까지는 명령 리스트에 어떤 작업을 할지 기록하는 과정이다.

Close()로 기록을 마치고 나면 ID3D12CommandList 포인터를 담은 배열을 하나 만든다. [ExecuteCommandLists()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12commandqueue-executecommandlists)의 첫 번째 인자는 제출할 명령 리스트의 개수이고 두 번째 인자는 그 배열의 시작 주소이다.

그렇다면 삼각형을 천 개 그린다고 가정하면 첫 번째 인자에 1000을 넘겨야 할까? 천 번의 그리기 명령을 한 명령 리스트에 기록했다면 여기에는 여전히 1을 넘긴다.

## 4. 명령을 제출한 뒤

ExecuteCommandLists() 함수에서 빠져나왔다고 해서 GPU가 그리기를 끝냈다고 볼 수는 없다. 해당 함수 뒤에서 명령 큐의 Signal()을 호출하는 부분이 이와 관련된다.

예를 들어 앞의 그리기 명령을 제출한 큐에 펜스 값을 5로 변경하도록 요청해 두었다고 가정하자. 이 큐 하나에서 값을 순서대로 증가시킨다면, CPU는 완료 값이 5 이상이 되었을 때 앞의 작업도 끝났다는 것을 알 수 있다. 이때 사용할 객체가 [Fence](/writing/d3d12-fence/)이다.

---

노션에 적어 둔 개념 정리 순서에 따라 렌더러 코드를 설명하는 데 AI의 도움을 받았다.

[← D3D12 Renderer](/portfolio/d3d12-renderer/#concepts)
