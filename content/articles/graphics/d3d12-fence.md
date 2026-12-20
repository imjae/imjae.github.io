---
title: "Direct3D 12 · Fence"
description: "명령 큐의 Signal() 함수를 호출한 시점에 GPU는 앞서 제출한 명령을 다 처리했을까? 펜스의 완료값과 CPU가 기다리는 시점을 확인해 보자."
slug: "d3d12-fence"
date: "2026-12-20"
dateBasis: "authored"
topic: "graphics"
kind: "note"
tags: ["Direct3D 12","C++"]
project: "d3d12-renderer"
series: "d3d12-concepts"
order: 5
draft: false
---

CPU에서 명령 리스트를 제출하고 나면 GPU가 해당 명령을 어디까지 실행했는지 확인할 필요가 있다. 이때 사용할 수 있는 객체가 ID3D12Fence이다.

[현재 렌더러의 헤더 파일](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.h#L27-L38)을 보면 동기화에 사용하는 변수가 세 개 있다.

```cpp
ComPtr<ID3D12Fence> m_fence;
UINT64 m_fenceValue = 0;
HANDLE m_fenceEvent = nullptr;
```

뒤에 붙은 Value와 Event의 역할을 구분해 가면서 [WaitForGPU() 함수](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L271-L292)를 살펴보자.

## 1. 명령 큐에 Signal() 요청

```cpp
const UINT64 fenceValue = m_fenceValue + 1;
if (FAILED(m_commandQueue->Signal(m_fence.Get(), fenceValue)))
{
    return false;
}

m_fenceValue = fenceValue;
```

처음에 CreateFence()로 생성한 펜스의 초기값은 0이다. m_fenceValue도 0이므로 처음 요청하는 fenceValue는 1이다.

여기서 Signal()을 호출하는 객체가 m_commandQueue라는 점에 유의하자. 해당 큐에서 앞의 작업을 끝내고 이 순서에 도달하면 m_fence의 값을 1로 설정하라는 요청이다. CPU가 마지막 줄에서 m_fenceValue에 1을 대입하는 시점과 GPU가 이 순서에 도달하는 시점은 다를 수 있다.

## 2. 완료한 값 확인

```cpp
if (m_fence->GetCompletedValue() >= fenceValue)
{
    return true;
}
```

현재까지 완료한 값이 1 이상이라면 앞서 제출했던 작업도 끝난 상태이기 때문에 함수에서 바로 빠져나온다. 여기서는 한 명령 큐에서 펜스 값을 순서대로 증가시킨다고 가정한다.

그런데 아직 0이라면 어떻게 해야 할까? GetCompletedValue()를 계속 호출해 1이 되었는지 반복해서 물어볼 수도 있겠지만 해당 렌더러에서는 이벤트를 사용한다.

## 3. 이벤트를 등록하는 부분과 기다리는 부분

```cpp
if (FAILED(m_fence->SetEventOnCompletion(fenceValue, m_fenceEvent)))
{
    return false;
}

return WaitForSingleObject(m_fenceEvent, INFINITE) == WAIT_OBJECT_0;
```

[SetEventOnCompletion()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12fence-seteventoncompletion)의 첫 번째 인자에는 기다릴 값인 1을, 두 번째 인자에는 Initialize()에서 생성해 둔 이벤트 핸들을 넘겨준다. 이렇게 해 두면 펜스의 완료 값이 1 이상이 되었을 때 해당 이벤트가 신호 상태가 된다.

실제로 CPU의 현재 스레드가 대기하는 부분은 바로 다음 줄인 WaitForSingleObject()이다. 만약 이벤트를 등록하고 이 줄을 실행하기 전에 GPU가 작업을 끝냈다면 어떨까? 이미 이벤트가 신호 상태이기 때문에 바로 대기에서 빠져나온다.

## 4. 펜스 값과 백 버퍼 인덱스

백 버퍼 인덱스가 0과 1을 번갈아 가며 나온다고 가정하고 세 프레임을 그려 보자.

| 프레임 | 백 버퍼 인덱스 | 큐에 요청할 펜스 값 |
| --- | --- | --- |
| 첫 번째 | 0 | 1 |
| 두 번째 | 1 | 2 |
| 세 번째 | 0 | 3 |

세 번째 프레임에서 0번 백 버퍼에 그린다고 해서 펜스 값까지 1로 되돌리면 어떻게 될까? 첫 번째 프레임의 작업이 끝났을 때 이미 1에 도달했기 때문에 완료 값이 1 이상이라는 조건만으로는 세 번째 프레임의 완료 여부를 구분할 수 없다.

현재 렌더러는 Render()를 끝낼 때마다 위의 함수를 호출한다. 반면 [HelloFrameBuffering](/writing/helloframebuffering/)에서는 할당자를 두 개 두고 **다음에 사용할 할당자에 마지막으로 기록한 명령**이 완료되었는지 확인한다. 같은 [Signal()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12commandqueue-signal)을 사용해도 어떤 값을 기다리느냐에 따라 대기 시점이 달라진다.

---

렌더러 코드를 바탕으로 예제와 설명을 정리하는 데 AI의 도움을 받았다.

[← D3D12 Renderer](/portfolio/d3d12-renderer/#concepts)
