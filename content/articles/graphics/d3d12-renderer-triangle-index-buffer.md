---
title: "D3D12Renderer_01_삼각형과 인덱스 버퍼"
description: "삼각형 두 개로 사각형을 그릴 때 공통으로 사용하는 정점은 어느 것일까? 정점 여섯 개를 정의했을 때와 인덱스 버퍼를 사용했을 때의 코드를 비교해 보자."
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

## 서론

앞서 [HelloWindow](/writing/hellowindow/)와 [HelloTriangle](/writing/hellotriangle/)에서 창을 생성하고 해당 창에 삼각형 하나를 그리기까지의 과정을 살펴보았다. 이제 샘플 코드를 참고해 직접 삼각형을 그려 보자.

HelloTriangle에서 삼각형을 그릴 때 사용했던 코드는 아래와 같다.

```c++
m_commandList->DrawInstanced(3, 1, 0, 0);
```

삼각형의 경우 정점 세 개를 정의해 주고 첫 번째 인자에 3을 넘겨주었다. 그렇다면 사각형의 경우 정점 네 개를 정의해 주고 위 함수의 첫 번째 인자에 4를 넘겨주면 될까?

이 부분은 삼각형을 하나 그려 본 후에 다시 살펴보기로 하자.

## 0. 개요 및 용어 정리

먼저 [D3D12Renderer.h](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.h) 파일부터 확인해 보자. 배경색을 칠하는 과정까지 사용했던 변수들은 제외하고 삼각형과 사각형을 그리기 위해 추가된 부분만 가져왔다.

```c++
struct Vertex
{
    XMFLOAT3 position; // x, y, z
    XMFLOAT4 color;    // r, g, b, a
};

ComPtr<ID3D12RootSignature> m_rootSignature;
ComPtr<ID3D12PipelineState> m_pipelineState;

ComPtr<ID3D12Resource> m_vertexBuffer;
D3D12_VERTEX_BUFFER_VIEW m_vertexBufferView{};

ComPtr<ID3D12Resource> m_indexBuffer;
D3D12_INDEX_BUFFER_VIEW m_indexBufferView{};
```

여기서 HelloTriangle을 살펴볼 때 없었던 변수가 마지막 두 개이다.

1. 인덱스 버퍼(ID3D12Resource, m_indexBuffer)는 정점 버퍼에 들어 있는 정점들을 어떤 순서로 가져다 사용할지 그 번호를 저장한다.
2. 인덱스 버퍼 뷰(D3D12_INDEX_BUFFER_VIEW, m_indexBufferView)는 인덱스 버퍼의 GPU 시작 주소, 읽을 범위의 크기, 인덱스 하나를 어떤 형식으로 읽을지에 대한 정보를 가지고 있다.

그런데 m_vertexBuffer와 m_indexBuffer의 자료형을 확인해 보면 둘 다 ID3D12Resource이다. 그렇다면 이 둘 중 어느 쪽에 정점 데이터가 들어 있고 어느 쪽에 인덱스 데이터가 들어 있는지는 어디서 구분하는 걸까? 아래에서 버퍼를 생성하는 부분과 실제로 그리기 명령을 기록하는 부분을 비교해 보자.

[Win32Application.cpp](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/Win32Application.cpp#L43-L69)의 wWinMain()에서 창을 생성한 후 해당 창의 핸들을 D3D12Renderer의 Initialize() 함수에 넘겨준다. 이후 메시지 루프에서 처리할 메시지가 없을 때 Render() 함수를 호출한다.

HelloTriangle의 경우 OnInit()에서 LoadPipeline()과 LoadAssets()를 호출했는데 해당 프로젝트에서는 이 두 함수에서 하던 작업을 Initialize()에서 같이 처리한다.

## 1. Initialize()

### 1-1. 디바이스 생성부터 명령 할당자 생성까지

[처음 삼각형을 그린 시점의 Initialize() 함수](https://github.com/imjae/d3d12-renderer/blob/5f0b3928d57f5887e8421f2402c8e1a1224f158e/D3D12Renderer/D3D12Renderer.cpp#L7-L91)를 확인해 보자.

디바이스와 명령 큐를 생성하고 스왑 체인에서 백 버퍼 두 개를 얻어 온다. 그리고 각 백 버퍼에 해당하는 RTV를 생성한 후 명령 할당자 한 개를 생성한다. 여기까지는 배경색을 칠할 때도 사용했던 부분이기 때문에 넘어가겠다.

### 1-2. 삼각형 그리기에 필요한 객체 생성

#### 1-2-1. 셰이더 로드 및 루트 시그니처 생성

```c++
ComPtr<ID3DBlob> vertexShader;
ComPtr<ID3DBlob> pixelShader;
HRESULT readVSHr = D3DReadFileToBlob(L"x64\\Debug\\shaders_VSMain.cso", &vertexShader);
if (FAILED(readVSHr)) return false;
HRESULT readPSHr = D3DReadFileToBlob(L"x64\\Debug\\shaders_PSMain.cso", &pixelShader);
if (FAILED(readPSHr)) return false;
```

HelloTriangle에서는 ReadDataFromFile() 함수에 셰이더 데이터의 주소를 받을 변수와 데이터의 크기를 받을 변수를 각각 넘겨주었다. 여기서는 D3DReadFileToBlob() 함수를 사용해 컴파일된 버텍스 셰이더와 픽셀 셰이더를 각각 ID3DBlob으로 받아 온다.

그렇다면 셰이더 데이터의 크기는 어디서 가져올까? 조금 아래에 있는 PSO를 설정하는 부분을 보면 아래와 같다.

```c++
psoDesc.VS = { vertexShader->GetBufferPointer(), vertexShader->GetBufferSize() };
psoDesc.PS = { pixelShader->GetBufferPointer(), pixelShader->GetBufferSize() };
```

ID3DBlob의 GetBufferPointer()와 GetBufferSize()를 호출해 각각 시작 주소와 바이트 수를 얻어 온다.

[루트 시그니처](/writing/d3d12-root-signature/)의 경우 HelloTriangle과 마찬가지로 루트 매개변수와 정적 샘플러의 개수가 모두 0이다. 해당 프로젝트에서는 정점 버퍼에서 가져온 위치와 색만을 사용해 삼각형을 그리기 때문이다.

#### 1-2-2. 버텍스 입력 레이아웃 정의 및 PSO 생성

```c++
const D3D12_INPUT_ELEMENT_DESC inputElements[] = {
    { "POSITION", 0, DXGI_FORMAT_R32G32B32_FLOAT, 0,
      static_cast<UINT>(offsetof(Vertex, position)),
      D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA, 0 },
    { "COLOR", 0, DXGI_FORMAT_R32G32B32A32_FLOAT, 0,
      static_cast<UINT>(offsetof(Vertex, color)),
      D3D12_INPUT_CLASSIFICATION_PER_VERTEX_DATA, 0 }
};
```

앞서 HelloTriangle의 입력 레이아웃을 살펴볼 때 다섯 번째 인자에 각각 0과 12가 들어가 있었다. 해당 코드에서는 이 부분에 offsetof를 사용했다.

예를 들어 `offsetof(Vertex, color)`의 경우 Vertex 구조체의 시작 위치로부터 color가 몇 바이트 떨어져 있는지를 구한다. 위에서 확인했던 Vertex 구조체를 보면 color 앞에 position이 있다. XMFLOAT3의 경우 float 세 개로 이루어져 있기 때문에 이 값이 12가 되는 것이다.

이제 [CreateGraphicsPipelineState()를 호출하는 부분](https://github.com/imjae/d3d12-renderer/blob/5f0b3928d57f5887e8421f2402c8e1a1224f158e/D3D12Renderer/D3D12Renderer.cpp#L128-L162)까지 살펴보자. 앞에서 생성한 루트 시그니처와 입력 레이아웃, 셰이더 정보를 psoDesc에 넣어 준다. PrimitiveTopologyType에는 TRIANGLE을 지정하고 렌더 타깃의 형식은 스왑 체인을 생성할 때 지정한 형식과 동일하게 설정한다.

여기서 한 가지만 기억하고 넘어가자. RasterizerState의 CullMode에 D3D12_CULL_MODE_NONE을 지정했다. 앞면과 뒷면을 모두 그리도록 한 것인데 이 부분은 나중에 사각형을 그릴 때 다시 확인해 보겠다.

#### 1-2-3. 정점 버퍼 생성

이제 실제로 [삼각형을 구성할 정점 세 개](https://github.com/imjae/d3d12-renderer/blob/5f0b3928d57f5887e8421f2402c8e1a1224f158e/D3D12Renderer/D3D12Renderer.cpp#L163-L167)를 정의해 보자.

```c++
const Vertex TriangleVertices[] = {
    { {  0.0f,  0.5f, 0.0f }, { 1.0f, 0.0f, 0.0f, 1.0f } },
    { {  0.5f, -0.5f, 0.0f }, { 0.0f, 1.0f, 0.0f, 1.0f } },
    { { -0.5f, -0.5f, 0.0f }, { 0.0f, 0.0f, 1.0f, 1.0f } }
};
```

첫 번째 점은 상단 중앙에 빨간색으로, 두 번째 점은 우측 하단에 초록색으로, 세 번째 점은 좌측 하단에 파란색으로 지정했다.

Vertex 한 개의 경우 위치가 12바이트, 색이 16바이트이기 때문에 총 28바이트이다. 정점은 세 개이므로 버퍼를 생성할 때 vertexBufferDesc의 Width에 `sizeof(TriangleVertices)`를 대입하면 84가 들어간다.

업로드 힙에 CreateCommittedResource() 함수로 버퍼를 생성한 후 배열의 내용을 복사하는 부분을 살펴보자.

```c++
const SIZE_T vertexDataSize = sizeof(TriangleVertices);

const D3D12_RANGE readRange{ 0, 0 };
void* mappedVertexData = nullptr;

const HRESULT mapHr = m_vertexBuffer->Map(0, &readRange, &mappedVertexData);
if (FAILED(mapHr)) return false;

std::memcpy(mappedVertexData, TriangleVertices, vertexDataSize);

const D3D12_RANGE writtenRange{ 0, vertexDataSize };
m_vertexBuffer->Unmap(0, &writtenRange);
```

HelloTriangle의 Map() 함수에서 세 번째 인자를 void**로 캐스팅했던 부분을 기억할 것이다. 여기서는 처음부터 mappedVertexData를 void*로 선언했기 때문에 해당 변수의 주소를 그대로 넘겨주면 된다.

그리고 Map()을 호출할 때는 범위에 0, 0을 넘겨주었는데 Unmap()을 호출할 때는 0, 84를 넘겨주었다. CPU에서 기존에 버퍼에 들어 있던 값을 읽을 일은 없고, 버퍼의 시작 위치에서부터 84바이트만큼 값을 써 주었기 때문이다.

#### 1-2-4. 정점 버퍼 뷰 설정

```c++
m_vertexBufferView.BufferLocation = m_vertexBuffer->GetGPUVirtualAddress();
m_vertexBufferView.SizeInBytes = static_cast<UINT>(vertexDataSize);
m_vertexBufferView.StrideInBytes = static_cast<UINT>(sizeof(Vertex));
```

[정점 버퍼 뷰](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/ns-d3d12-d3d12_vertex_buffer_view)의 SizeInBytes에는 정점 배열 전체 크기인 84가 들어가고 StrideInBytes에는 정점 하나의 크기인 28이 들어간다.

여기서 두 번째 정점의 색을 읽어 오고 싶다고 가정해 보자. 정점 버퍼의 시작 위치에서 정점 하나의 크기인 28바이트만큼 이동하면 두 번째 정점의 position이 있는 위치이다. 이 위치에서 앞서 입력 레이아웃에 지정했던 12바이트만큼 더 이동하면 두 번째 정점의 color가 있는 위치가 된다. 즉 시작 위치에서 40바이트 떨어진 곳에 초록색을 지정했던 값이 들어 있다.

### 1-3. 명령 리스트 및 동기화 객체 생성

명령 리스트를 생성한 후 바로 Close()를 호출한다. 첫 프레임부터 Render() 함수 안에서 명령 리스트를 Reset()하기 때문이다. 이후 펜스와 이벤트 핸들을 생성하면 초기화가 끝난다.

## 2. Render()

### 2-1. 그리기 상태 설정

[Render() 함수](https://github.com/imjae/d3d12-renderer/blob/5f0b3928d57f5887e8421f2402c8e1a1224f158e/D3D12Renderer/D3D12Renderer.cpp#L259-L322)에서 명령 할당자와 명령 리스트를 Reset()한다. 이때 명령 리스트의 Reset() 함수에 두 번째 인자로 앞에서 생성한 m_pipelineState.Get()을 넘겨준다.

그리고 현재 백 버퍼의 상태를 PRESENT에서 RENDER_TARGET으로 전환한 후 ClearRenderTargetView() 함수로 배경색을 칠하는 명령을 기록한다. 뷰포트와 시저 사각형의 경우 현재 백 버퍼의 GetDesc() 함수를 통해 얻어 온 너비와 높이로 설정한다.

### 2-2. 삼각형 그리기 명령 기록

```c++
m_commandList->SetGraphicsRootSignature(m_rootSignature.Get());
m_commandList->RSSetViewports(1, &viewport);
m_commandList->RSSetScissorRects(1, &scissorRect);

m_commandList->OMSetRenderTargets(1, &rtvHandle, FALSE, nullptr);
m_commandList->IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
m_commandList->IASetVertexBuffers(0, 1, &m_vertexBufferView);
m_commandList->DrawInstanced(3, 1, 0, 0);
```

루트 시그니처, 뷰포트, 시저 사각형을 설정하고 OMSetRenderTargets()로 이번에 삼각형을 그릴 렌더 타깃을 지정한다. 여기서 중요한 건 마지막 세 함수이다. 각각 살펴보자.

먼저 IASetPrimitiveTopology()에 TRIANGLELIST를 넘겨주었다. 정점 세 개씩을 묶어 독립된 삼각형 하나로 조립하겠다는 뜻이다.

IASetVertexBuffers()의 첫 번째, 두 번째 인자인 0과 1은 입력 슬롯 0번부터 정점 버퍼 뷰 한 개를 연결하겠다는 뜻이다. 세 번째 인자로는 앞에서 설정해 둔 m_vertexBufferView의 주소를 넘겨주었다.

이제 [DrawInstanced()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12graphicscommandlist-drawinstanced) 함수이다. 첫 번째 인자는 인스턴스 하나에 사용할 정점의 개수이고 두 번째 인자는 그릴 인스턴스의 개수이다. 세 번째, 네 번째 인자는 각각 시작 정점 인덱스와 시작 인스턴스 인덱스이다. 해당 프로젝트에서는 0번 정점부터 세 개를 사용해 삼각형 한 개를 그린다.

### 2-3. 삼각형 내부의 색은 어디서 정해지는가?

![상단은 빨간색, 우측 하단은 초록색, 좌측 하단은 파란색으로 지정한 첫 삼각형](/media/d3d12-renderer-triangle-index-buffer/triangle.png)

삼각형을 그린 결과이다. 위에서 정점을 정의할 때 빨간색, 초록색, 파란색 세 가지 색만 지정해 주었다. 그런데 삼각형의 밑변 가운데를 보면 청록색이 보인다.

[shaders.hlsl](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/shaders.hlsl) 파일을 확인해 보자.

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

버텍스 셰이더에서는 위치에 w값 1을 추가해 SV_POSITION으로 넘겨주고 색의 경우 그대로 넘겨준다. 픽셀 셰이더에서도 전달받은 색을 그대로 반환한다. 두 함수 어디에도 초록색과 파란색을 섞어 주는 부분이 없다.

여기서 VSMain()에 들어오는 input.color와 PSMain()에 들어오는 input.color가 각각 어느 위치의 색인지 생각해 보자. 전자의 경우 정점 버퍼에서 읽어 온 정점 하나의 색이다. 후자의 경우 래스터화 과정에서 삼각형을 구성하는 세 정점의 색을 해당 픽셀의 위치에 따라 [보간한 값](https://learn.microsoft.com/en-us/windows/win32/direct3dhlsl/dx-graphics-hlsl-struct#interpolation-modifiers-introduced-in-shader-model-4)이다.

예를 들어 밑변의 중점에서는 좌측 하단의 파란색과 우측 하단의 초록색이 절반씩 섞이게 된다.

### 2-4. 명령 리스트 제출 및 WaitForGPU()

그리기 명령을 기록한 후 현재 백 버퍼의 상태를 다시 PRESENT로 전환하고 명령 리스트를 닫아 준다. 이후 ExecuteCommandLists()를 호출해 명령 리스트를 큐에 제출하고 Present(1, 0)을 호출한다.

현재 백 버퍼는 두 개이지만 명령 할당자는 한 개만 생성했다. 따라서 다음 Render() 함수의 첫 부분에서 [명령 할당자를 Reset()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12commandallocator-reset)하기 전에 GPU가 이전 명령을 모두 실행했는지를 확인해야 한다. 이 부분을 담당하는 함수가 [WaitForGPU()](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L271-L292)이다.

## 3. 삼각형 두 개로 사각형 그리기

이제 서론에서 이야기했던 정점 네 개를 정의하고 DrawInstanced()의 첫 번째 인자에 4를 넘겨주는 경우를 생각해 보자.

TRIANGLELIST의 경우 정점 세 개씩을 묶는다고 했다. 0, 1, 2번 정점으로 삼각형 하나를 그리고 나면 3번 정점 하나만 남게 된다. 따라서 두 번째 삼각형을 구성할 수 없다.

### 3-1. Initialize()

우선 [정점 여섯 개를 정의했던 코드](https://github.com/imjae/d3d12-renderer/blob/74677d0966f7cc48d57a8dcb8dddcdfbe70ac856/D3D12Renderer/D3D12Renderer.cpp#L164-L171)를 확인해 보자.

```c++
const Vertex TriangleVertices[] = {
    { { -0.5f,  0.5f, 0.0f }, { 1.0f, 0.0f, 0.0f, 1.0f } }, // 좌측 상단
    { { -0.5f, -0.5f, 0.0f }, { 0.0f, 1.0f, 0.0f, 1.0f } }, // 좌측 하단
    { {  0.5f, -0.5f, 0.0f }, { 0.0f, 0.0f, 1.0f, 1.0f } }, // 우측 하단
    { { -0.5f,  0.5f, 0.0f }, { 1.0f, 0.0f, 0.0f, 1.0f } }, // 좌측 상단
    { {  0.5f,  0.5f, 0.0f }, { 0.0f, 1.0f, 0.0f, 1.0f } }, // 우측 상단
    { {  0.5f, -0.5f, 0.0f }, { 0.0f, 0.0f, 1.0f, 1.0f } }  // 우측 하단
};
```

처음 세 개로 좌측 하단의 삼각형을, 나머지 세 개로 우측 상단의 삼각형을 구성했다. 배열의 첫 번째와 네 번째, 세 번째와 여섯 번째 원소를 각각 비교해 보자. 위치와 색이 모두 같다.

정점이 세 개에서 여섯 개로 늘어났기 때문에 sizeof(TriangleVertices)는 168이 된다. 그렇다면 m_vertexBufferView의 StrideInBytes도 두 배로 늘어날까? 정점 하나를 구성하는 데이터는 그대로이기 때문에 이 값은 여전히 28이다.

### 3-2. Render()

[해당 시점의 Render() 함수](https://github.com/imjae/d3d12-renderer/blob/74677d0966f7cc48d57a8dcb8dddcdfbe70ac856/D3D12Renderer/D3D12Renderer.cpp#L306-L309)에서 DrawInstanced()를 호출하는 부분이다.

```c++
m_commandList->DrawInstanced(6, 2, 0, 0);
```

삼각형 두 개를 그려야 하기 때문에 두 번째 인자에 2를 넘겨준 것일까?

첫 번째 인자에 6을 넘겨준 것만으로 이미 삼각형 두 개가 만들어진다. 두 번째 인자는 인스턴스의 개수이기 때문에 위와 같이 호출하면 **삼각형 두 개로 이루어진 사각형을 두 번** 그리게 된다.

그런데 화면에는 사각형 한 개만 보인다. 해당 셰이더에서는 인스턴스에 따라 위치나 색을 변경하는 부분이 없고 블렌딩도 꺼 두었다. 따라서 동일한 위치에 동일한 색으로 한 번 더 그리게 된다. 사각형 한 개를 그리려면 두 번째 인자에는 1을 넘겨주면 된다.

## 4. 인덱스 버퍼를 사용해 사각형 그리기

앞에서 똑같은 정점 두 개가 배열에 한 번씩 더 들어가는 것을 확인했다. 그렇다면 좌측 상단의 정점을 처음에 한 번만 정의해 두고 두 번째 삼각형을 그릴 때도 해당 정점을 가져다 쓰면 되지 않을까?

### 4-1. Initialize()

#### 4-1-1. 정점 배열과 인덱스 배열 정의

[인덱스 버퍼를 추가한 시점의 코드](https://github.com/imjae/d3d12-renderer/blob/cec5afb832b3373d105dea725b029e684845a445/D3D12Renderer/D3D12Renderer.cpp#L165-L245)를 확인해 보자. 중복되는 정점을 제외하고 네 개만 정의했다.

```c++
const Vertex RectangleVertices[] = {
    { { -0.5f,  0.5f, 0.0f }, { 1.0f, 0.0f, 0.0f, 1.0f } }, // 좌측 상단
    { { -0.5f, -0.5f, 0.0f }, { 0.0f, 1.0f, 0.0f, 1.0f } }, // 좌측 하단
    { {  0.5f, -0.5f, 0.0f }, { 0.0f, 0.0f, 1.0f, 1.0f } }, // 우측 하단
    { {  0.5f,  0.5f, 0.0f }, { 0.0f, 1.0f, 0.0f, 1.0f } }  // 우측 상단
};
```

그리고 정점 버퍼를 생성하고 난 후 아래와 같이 인덱스 배열을 정의했다.

```c++
const std::uint16_t RectangleIndices[] = {
    0, 2, 1,
    0, 3, 2
};
```

두 배열을 같이 놓고 읽어 보자.

| 인덱스 | 정점의 위치 | 색 |
| --- | --- | --- |
| 0 | 좌측 상단 | 빨간색 |
| 1 | 좌측 하단 | 초록색 |
| 2 | 우측 하단 | 파란색 |
| 3 | 우측 상단 | 초록색 |

첫 번째 삼각형은 좌측 상단, 우측 하단, 좌측 하단 순서로 정점을 가져온다. 두 번째 삼각형은 좌측 상단, 우측 상단, 우측 하단 순서이다. 두 삼각형에서 공통으로 사용하는 0번과 2번 정점이 사각형의 대각선을 이루게 된다.

여기서 1번과 3번 정점의 경우 색이 동일한데도 따로 정의해 주었다. 색은 같지만 위치가 다르기 때문이다. 현재 정점 하나에는 위치와 색이 같이 들어 있기 때문에 같은 번호를 넘겨주면 두 값 모두 같은 정점에서 가져오게 된다.

#### 4-1-2. 인덱스 버퍼 생성 및 뷰 설정

```c++
const UINT indexBufferSize = static_cast<UINT>(sizeof(RectangleIndices));

D3D12_RESOURCE_DESC indexBufferDesc = vertexBufferDesc;
indexBufferDesc.Width = indexBufferSize;
```

정점 버퍼를 생성할 때 사용했던 vertexBufferDesc를 그대로 복사해 Width만 변경했다. std::uint16_t 한 개의 크기가 2바이트이고 배열에 여섯 개가 들어 있기 때문에 Width에는 12가 들어간다.

이후 CreateCommittedResource()로 업로드 힙에 버퍼를 생성하고 Map(), memcpy(), Unmap()으로 데이터를 복사하는 과정도 동일하다. 이제 [인덱스 버퍼 뷰](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/ns-d3d12-d3d12_index_buffer_view)를 설정하는 부분을 살펴보자.

```c++
m_indexBufferView.BufferLocation = m_indexBuffer->GetGPUVirtualAddress();
m_indexBufferView.SizeInBytes = indexBufferSize;
m_indexBufferView.Format = DXGI_FORMAT_R16_UINT;
```

앞에서 정점 버퍼 뷰를 설정할 때는 StrideInBytes에 28을 넣어 주었는데 여기서는 해당 멤버가 없다. 대신 Format에 DXGI_FORMAT_R16_UINT를 지정해 부호 없는 16비트 정수 하나씩 읽어 오도록 했다.

정점을 여섯 개 정의했을 경우 배열의 크기는 168바이트였다. 지금은 정점 네 개가 112바이트, 인덱스 여섯 개가 12바이트로 총 124바이트이다. 여기서 44바이트 차이는 두 배열의 크기만을 가지고 계산한 값이다. 실제 GPU 메모리 할당 시의 정렬이나 할당 단위는 포함하지 않았다.

### 4-2. Render()

```c++
m_commandList->IASetVertexBuffers(0, 1, &m_vertexBufferView);
m_commandList->IASetIndexBuffer(&m_indexBufferView);
m_commandList->DrawIndexedInstanced(6, 1, 0, 0, 0);
```

이제 헤더 파일을 살펴볼 때 이야기했던 두 버퍼를 어느 용도로 사용할지 정하는 부분이 나온다. 정점 버퍼 뷰는 IASetVertexBuffers()에, 인덱스 버퍼 뷰는 IASetIndexBuffer()에 넘겨준다.

그리고 DrawInstanced()를 호출했던 부분이 [DrawIndexedInstanced()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12graphicscommandlist-drawindexedinstanced)로 변경되었다. 첫 번째 인자에 똑같이 6이 들어가 있는데 정점은 네 개밖에 정의하지 않았다. 각각의 인자를 확인해 보자.

1. IndexCountPerInstance는 인스턴스 하나에 사용할 인덱스의 개수이다. 인덱스 배열에 들어 있는 여섯 개를 모두 사용하기 때문에 6을 넘겨준다.
2. InstanceCount는 그릴 인스턴스의 개수이다. 사각형 한 개를 그리기 때문에 1을 넘겨준다.
3. StartIndexLocation은 인덱스 버퍼에서 처음 읽어 올 인덱스의 위치이다. 배열의 처음부터 읽기 때문에 0을 넘겨준다.
4. BaseVertexLocation은 인덱스 버퍼에서 읽어 온 값에 더해 줄 값이다. 0을 넘겼기 때문에 읽어 온 값을 그대로 정점 번호로 사용한다.
5. StartInstanceLocation은 시작 인스턴스 인덱스이다. 해당 프로젝트에서는 인스턴스별로 따로 지정한 데이터가 없기 때문에 0을 넘겨준다.

예를 들어 RectangleIndices의 두 번째 원소를 읽어 보자. 인덱스 버퍼의 시작 위치에서 2바이트 떨어진 곳에 들어 있는 값은 2이다. 이 값을 가지고 정점 버퍼의 시작 위치에서 `2 × 28 = 56`바이트만큼 이동하면 우측 하단의 파란색 정점이 있는 위치가 된다.

그렇다면 두 번째 삼각형만 그리기 위해서는 어떤 인자를 변경해야 할까? 이 부분은 [Vertex Buffer와 Index Buffer](/writing/d3d12-vertex-index-buffer/)에서 실제로 인자를 바꾸어 확인해 보았다.

### 4-3. 인덱스 배열에 따라 색이 달라지는 이유

정점 여섯 개를 정의했을 때와 인덱스 버퍼를 사용했을 때의 결과를 비교해 보았다. 960×540 크기로 각각 렌더링한 후 Present() 직전에 복사한 두 백 버퍼의 RGBA 값이 모든 픽셀에서 일치했다.

그런데 앞에서 두 정점 배열을 유심히 봤다면 한 가지 다른 부분을 발견했을 것이다. 처음에 좌측 하단의 삼각형을 그릴 때는 지금의 정점 번호로 0, 1, 2 순서였는데 인덱스 배열에는 0, 2, 1 순서로 들어가 있다.

정점을 도는 방향이 반대인데 왜 같은 결과가 나왔을까? 앞에서 PSO를 생성할 때 CullMode에 D3D12_CULL_MODE_NONE을 지정했다. 따라서 해당 삼각형이 뒷면이 되더라도 그려지게 된다.

이번에는 정점 버퍼와 셰이더를 그대로 두고 인덱스 배열만 아래와 같이 바꿔 보자.

```c++
const std::uint16_t RectangleIndices[] = {
    0, 3, 1,
    1, 3, 2
};
```

| 기존 배열 | 변경한 배열 |
| --- | --- |
| ![좌측 상단의 빨간색과 우측 하단의 파란색이 가운데에서 보라색으로 섞이는 사각형](/media/d3d12-renderer-triangle-index-buffer/diagonal-02.png) | ![좌측 하단과 우측 상단의 초록색을 잇는 대각선이 가운데를 지나는 사각형](/media/d3d12-renderer-triangle-index-buffer/diagonal-13.png) |

좌측과 우측 사각형의 네 꼭짓점에 지정한 색은 동일하다. 그런데 가운데 색을 보면 좌측은 보라색이고 우측은 초록색이다.

처음 삼각형을 그렸을 때 밑변의 가운데 색이 어떻게 정해졌는지 다시 생각해 보자. 양 끝에 지정한 파란색과 초록색이 절반씩 섞였다. 그렇다면 지금 사각형의 가운데를 지나는 변의 양 끝에는 각각 어떤 색을 지정해 두었을까?

기존 인덱스 배열에서 두 삼각형이 공통으로 사용하는 정점은 0번과 2번이다. 각각 빨간색과 파란색이기 때문에 해당 변의 가운데는 보라색이 된다.

변경한 배열에서 공통으로 사용하는 정점은 1번과 3번이다. 위의 표를 다시 확인해 보면 좌측 하단과 우측 상단에 모두 초록색을 지정해 두었다. 따라서 이 두 점을 잇는 변의 경우 어느 위치에서 색을 보간하더라도 초록색이 된다.

---

렌더러의 설계, 구현, 디버깅은 직접 진행하고 [Microsoft DirectX 샘플](https://github.com/microsoft/DirectX-Graphics-Samples/tree/master/Samples/Desktop/D3D12HelloWorld)을 참고했다. 글 작성과 비교용 빌드, 백 버퍼 캡처에는 AI의 도움을 받았다.

[← D3D12 Renderer 개발 기록](/portfolio/d3d12-renderer/) · [공부 계획서](/writing/d3d12-renderer-study-plan/) · [HelloTriangle 샘플 분석](/writing/hellotriangle/)
