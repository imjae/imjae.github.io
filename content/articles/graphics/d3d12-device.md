---
title: "Direct3D 12 · Device"
description: "D3D12CreateDevice() 함수의 첫 번째 인자에 어댑터 대신 nullptr을 넘겨주면 어떻게 될까? 디바이스를 생성하고 해당 디바이스로 어떤 객체들을 만드는지 살펴보자."
slug: "d3d12-device"
date: "2026-12-08"
dateBasis: "notion"
updated: "2026-12-20"
topic: "graphics"
kind: "note"
tags: ["Direct3D 12","C++"]
project: "d3d12-renderer"
series: "d3d12-concepts"
order: 1
draft: false
---

Direct3D 12에서 명령 큐, 명령 할당자, 버퍼 등의 객체를 생성할 때 사용하는 객체. ID3D12Device 인터페이스로 다룬다.

[HelloWindow](/writing/hellowindow/)의 LoadPipeline() 함수를 살펴보면 처음에 Factory를 생성하고 그래픽 어댑터를 얻어 온 뒤 Device를 생성한다. 여기서 어댑터를 얻어 왔는데 왜 또 디바이스를 생성하는 건지 궁금할 수 있다.

## 1. 그래픽 어댑터와 Device

내장 그래픽과 외장 그래픽을 둘 다 사용하고 있는 환경이라고 가정해 보자. 이때 DXGI Factory를 통해 시스템에 어떤 그래픽 어댑터가 있는지 하나씩 확인할 수 있다. 이 중 사용할 어댑터를 하나 골랐다면 해당 어댑터를 첫 번째 인자로 넘겨 Direct3D 12 디바이스를 생성한다.

[HelloTriangle에서 디바이스를 생성하는 부분](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/Samples/Desktop/D3D12HelloWorld/src/HelloTriangle/D3D12HelloTriangle.cpp#L54-L77)을 확인해 보자.

```cpp
ComPtr<IDXGIAdapter1> hardwareAdapter;
GetHardwareAdapter(factory.Get(), &hardwareAdapter);

ThrowIfFailed(D3D12CreateDevice(
    hardwareAdapter.Get(),
    D3D_FEATURE_LEVEL_11_0,
    IID_PPV_ARGS(&m_device)));
```

GetHardwareAdapter()에서 사용할 어댑터를 골라 hardwareAdapter에 담아 주었다. 그 아래에서 해당 어댑터를 사용해 생성한 디바이스가 m_device에 들어간다. 이후 정점 버퍼가 필요하다면 이 m_device를 통해 리소스를 생성한다.

## 2. D3D12CreateDevice()

이번에는 [직접 구현 중인 렌더러의 Initialize()](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L7-L19)를 확인해 보자.

```cpp
const HRESULT deviceHr = D3D12CreateDevice(
    nullptr,
    D3D_FEATURE_LEVEL_11_0,
    IID_PPV_ARGS(&m_device)
);
```

함수 이름은 같은데 이번에는 첫 번째 인자에 nullptr이 들어가 있다.

1. 첫 번째 인자는 사용할 어댑터이다. nullptr을 전달하면 기본 어댑터를 사용한다. DXGI에서 EnumAdapters()로 열거했을 때 첫 번째로 얻는 어댑터이다.
2. 두 번째 인자는 해당 어댑터에 요구하는 최소 기능 수준이다. 여기서 11_0을 넘겨주었다고 해서 Direct3D 11 디바이스가 생성되는 건 아니다. 사용하려는 API는 Direct3D 12이고 요구하는 기능 수준이 11_0인 것이다.
3. 마지막에 사용한 IID_PPV_ARGS는 매크로이다. [함수의 원형](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-d3d12createdevice)을 확인해 보면 세 번째와 네 번째 인자가 따로 있다. 요청할 인터페이스의 ID와 그 인터페이스 포인터를 받을 주소이다.

### 2-1. 같은 함수가 두 번 호출되는 이유

Microsoft 샘플의 [GetHardwareAdapter()](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/Samples/Desktop/D3D12HelloWorld/src/HelloTriangle/DXSample.cpp) 안으로 들어가 보면 어댑터를 찾는 도중에도 D3D12CreateDevice()를 호출한다.

```cpp
D3D12CreateDevice(adapter.Get(), D3D_FEATURE_LEVEL_11_0,
                  _uuidof(ID3D12Device), nullptr)
```

이번에는 **마지막 인자**가 nullptr이다. 이 경우 해당 어댑터가 요구한 기능 수준을 지원하는지만 확인한다. 지원한다면 S_FALSE가 반환되는데 SUCCEEDED()로 검사하면 참이다. 따라서 이 어댑터를 선택하고 반복문을 빠져나올 수 있다.

처음에는 사용 가능한지 확인했고 LoadPipeline()으로 돌아온 뒤에는 실제로 사용할 디바이스의 인터페이스를 받아 온 것이다.

## 3. Device를 사용해 생성하는 객체

삼각형 하나를 그리기까지 m_device를 사용하는 부분을 몇 개만 찾아보자.

| 호출하는 함수 | 생성할 객체 |
| --- | --- |
| CreateCommandQueue() | 기록을 끝낸 명령 리스트를 제출할 명령 큐 |
| CreateDescriptorHeap() | 백 버퍼의 RTV를 기록할 디스크립터 힙 |
| CreateCommittedResource() | 정점 데이터 등을 저장할 리소스 |
| CreateGraphicsPipelineState() | 삼각형을 그릴 때 사용할 PSO |

한 가지 빠진 게 있다. 화면에 출력할 백 버퍼를 관리하는 스왑 체인은 어디서 생성했을까? 해당 부분을 보면 m_device가 아닌 factory에서 CreateSwapChainForHwnd()를 호출한다. 그리고 이 함수의 첫 번째 인자로 전달하는 객체가 다음에 살펴볼 [명령 큐](/writing/d3d12-command-queue/)이다.

---

노션에 적어 둔 개념 정리 순서에 따라 렌더러 코드를 설명하는 데 AI의 도움을 받았다.

[← D3D12 Renderer](/portfolio/d3d12-renderer/#concepts)
