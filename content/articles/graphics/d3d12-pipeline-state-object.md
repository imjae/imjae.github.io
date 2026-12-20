---
title: "Direct3D 12 · Pipeline State Object"
description: "삼각형을 그리기 위한 설정 중 어느 부분을 PSO에 저장해 두는 것일까? HelloTriangle의 초기화 코드와 명령을 기록하는 코드를 비교해 보자."
slug: "d3d12-pipeline-state-object"
date: "2026-11-21"
dateBasis: "notion"
updated: "2026-12-20"
topic: "graphics"
kind: "note"
tags: ["Direct3D 12","C++","HLSL"]
project: "d3d12-renderer"
series: "d3d12-concepts"
order: 7
draft: false
---

GPU가 그리기나 계산 작업을 수행할 때 사용할 파이프라인 설정을 묶어 둔 객체. 그래픽 PSO는 정점을 어떻게 읽고, 어떤 셰이더를 실행하고, 삼각형을 어떻게 픽셀로 바꾸고, 그 색을 어떻게 출력할지 등을 정한다.

Direct3D 12에서는 이 객체를 ID3D12PipelineState 인터페이스로 다룬다.

## 1. PSO에 들어가는 설정

1. **셰이더**는 정점 셰이더, 픽셀 셰이더 등 각 단계에서 실행할 프로그램을 지정한다.
2. **입력 레이아웃과 도형 유형**은 정점 데이터의 바이트를 어떻게 해석하고 점, 선, 삼각형 중 어떤 종류의 도형을 처리할지 정한다.
3. **래스터라이저 상태**는 삼각형 내부를 채울지, 윤곽선만 그릴지, 뒷면을 제외할지 정한다.
4. **깊이, 스텐실과 블렌딩**은 어느 픽셀을 쓸지 판단하고 새 색을 대상에 이미 저장된 색과 어떻게 섞을지 정한다.
5. **출력 대상 설정**은 렌더 타깃의 개수와 픽셀 형식, 깊이 버퍼 형식, 픽셀당 샘플 수를 지정한다.
6. **[루트 시그니처](/writing/d3d12-root-signature/)**는 셰이더에 텍스처나 상수 버퍼를 연결할 때 사용할 슬롯 구성을 지정한다.

그리기에 사용할 구체적인 정점 버퍼, 텍스처, RTV와 뷰포트는 명령 리스트에서 설정한다. 예를 들어 PSO에서 출력 형식을 RGBA8로 정한다. 그리고 어떤 RGBA8 렌더 타깃에 그릴지는 OMSetRenderTargets()로 지정한다. 따라서 같은 PSO를 여러 물체나 여러 백 버퍼에 재사용할 수 있다.

## 2. PSO 생성

아래는 [HelloTriangle의 LoadAssets()](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/Samples/Desktop/D3D12HelloWorld/src/HelloTriangle/D3D12HelloTriangle.cpp#L154-L187)에서 PSO를 생성하는 코드이다.

```cpp
UINT8* pVertexShaderData = nullptr;
UINT8* pPixelShaderData = nullptr;
UINT vertexShaderDataLength = 0;
UINT pixelShaderDataLength = 0;

ThrowIfFailed(ReadDataFromFile(
    GetAssetFullPath(L"shaders_VSMain.cso").c_str(),
    &pVertexShaderData,
    &vertexShaderDataLength));
ThrowIfFailed(ReadDataFromFile(
    GetAssetFullPath(L"shaders_PSMain.cso").c_str(),
    &pPixelShaderData,
    &pixelShaderDataLength));

// Define the vertex input layout. | 정점 입력 레이아웃을 정의한다.
D3D12_INPUT_ELEMENT_DESC inputElementDescs[] =
{
    { "POSITION", 0, DXGI_FORMAT_R32G32B32_FLOAT, 0, 0, D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA, 0 },
    { "COLOR", 0, DXGI_FORMAT_R32G32B32A32_FLOAT, 0, 12, D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA, 0 }
};

// Describe and create the graphics pipeline state object (PSO). | 그래픽 파이프라인 상태 객체(PSO)의 설정을 정의하고 생성한다.
D3D12_GRAPHICS_PIPELINE_STATE_DESC psoDesc = {};
psoDesc.InputLayout = { inputElementDescs, _countof(inputElementDescs) };
psoDesc.pRootSignature = m_rootSignature.Get();
psoDesc.VS = CD3DX12_SHADER_BYTECODE(pVertexShaderData, vertexShaderDataLength);
psoDesc.PS = CD3DX12_SHADER_BYTECODE(pPixelShaderData, pixelShaderDataLength);
psoDesc.RasterizerState = CD3DX12_RASTERIZER_DESC(D3D12_DEFAULT);
psoDesc.BlendState = CD3DX12_BLEND_DESC(D3D12_DEFAULT);
psoDesc.DepthStencilState.DepthEnable = FALSE;
psoDesc.DepthStencilState.StencilEnable = FALSE;
psoDesc.SampleMask = UINT_MAX;
psoDesc.PrimitiveTopologyType = D3D12_PRIMITIVE_TOPOLOGY_TYPE_TRIANGLE;
psoDesc.NumRenderTargets = 1;
psoDesc.RTVFormats[0] = DXGI_FORMAT_R8G8B8A8_UNORM;
psoDesc.SampleDesc.Count = 1;
ThrowIfFailed(m_device->CreateGraphicsPipelineState(
    &psoDesc,
    IID_PPV_ARGS(&m_pipelineState)));
```

위에서 VS와 PS에 넘겨주는 값은 각각 컴파일된 셰이더의 시작 주소와 바이트 수로 초기화한 구조체이다. 그 앞에 설정한 입력 레이아웃을 보면 POSITION에는 0, COLOR에는 12가 들어가 있다. 정점 하나에서 위치가 차지하는 크기가 float 세 개, 즉 12바이트이기 때문에 색은 그 다음 위치인 12바이트부터 읽게 된다.

설정이 끝났다면 CreateGraphicsPipelineState()에 psoDesc의 주소를 넘겨준다. 이렇게 생성된 객체가 m_pipelineState에 들어간다.

## 3. 그리기 명령을 기록할 때 지정하는 값

여기서 한 가지 의문이 들 수 있다. PrimitiveTopologyType에 이미 TRIANGLE을 지정했는데 PopulateCommandList() 함수에서 왜 아래와 같이 삼각형을 그리겠다고 또 한 번 지정하는 걸까?

```cpp
m_commandList->IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
```

정점 6개를 순서대로 읽는다고 가정해 보자. TRIANGLELIST라면 0, 1, 2번과 3, 4, 5번 정점으로 삼각형 두 개를 만든다. TRIANGLESTRIP이라면 처음 세 정점으로 삼각형 하나를 만들고 이후 정점이 하나씩 들어올 때마다 앞의 두 정점을 함께 사용한다. 이 경우에는 삼각형 네 개가 만들어진다.

두 경우 모두 PSO에는 TRIANGLE을 설정한다. 삼각형을 구성하기 위해 정점들을 어떻게 묶을지는 명령 리스트에서 정하게 된다.

| PSO를 생성할 때 | 명령 리스트에 기록할 때 |
| --- | --- |
| InputLayout으로 위치와 색을 읽을 형식을 지정한다. | IASetVertexBuffers()로 해당 데이터가 있는 구간을 지정한다. |
| RTVFormats[0]에 출력할 색의 형식을 지정한다. | OMSetRenderTargets()로 이번에 그릴 백 버퍼의 RTV를 지정한다. |
| pRootSignature에 셰이더와 맞는 루트 시그니처를 지정한다. | SetGraphicsRootSignature()로 그리기에 사용할 루트 시그니처를 설정한다. |

[직접 구현한 렌더러](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L124-L163)의 경우도 마찬가지이다. 같은 PSO를 두고 백 버퍼 인덱스에 따라 RTV 핸들만 바꿔 줄 수 있다. 반대로 현재 SOLID로 채우는 삼각형을 윤곽선만 보이도록 바꾸려면 이 코드에서는 FillMode를 WIREFRAME으로 설정한 PSO가 따로 필요하다.

[Microsoft의 파이프라인 상태 설명](https://learn.microsoft.com/en-us/windows/win32/direct3d12/managing-graphics-pipeline-state-in-direct3d-12) · [샘플 코드의 MIT 라이선스](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/LICENSE)

---

노션에 작성한 글을 바탕으로 예제와 설명을 AI의 도움을 받아 보완했다.

[← D3D12 Renderer](/portfolio/d3d12-renderer/#concepts)
