---
title: "Direct3D 12 · Root Signature"
description: "HLSL에서 b0에 선언한 상수 버퍼는 어디에서 연결해 주는 것일까? 삼각형의 밝기를 바꿔 보고 텍스처를 읽을 때 사용하는 정적 샘플러도 살펴보자."
slug: "d3d12-root-signature"
date: "2026-11-21"
dateBasis: "notion"
updated: "2026-12-20"
topic: "graphics"
kind: "note"
tags: ["Direct3D 12","C++","HLSL"]
project: "d3d12-renderer"
series: "d3d12-concepts"
order: 6
draft: false
---

셰이더가 사용할 버퍼나 텍스처를 어느 자리에 연결할지 정하는 객체.

같은 픽셀 셰이더로 삼각형을 두 번 그리는데, 두 번째 삼각형은 조금 어둡게 그리고자 한다고 가정해 보자. 픽셀 셰이더에서는 색에 brightness 값을 곱하고 C++ 코드에서는 삼각형을 그릴 때마다 사용할 밝기 값을 정해 주고 싶다.

이때 픽셀 셰이더는 밝기 값을 읽을 슬롯을 지정하고 C++ 코드에서는 그 값을 담은 버퍼를 해당 슬롯에 연결한다. Direct3D 12에서 이 연결 방식을 정의하는 객체가 루트 시그니처이다.

## 1. 루트 매개변수 사용 예 (상수 버퍼)

```hlsl
cbuffer DrawSettings : register(b0)
{
    float brightness;
};

float4 PSMain(PSInput input) : SV_TARGET
{
    return float4(input.color.rgb * brightness, input.color.a);
}
```

`register(b0)`은 상수 버퍼용 0번 레지스터에서 DrawSettings의 내용을 읽겠다는 선언이다. 여기서 b가 붙는 이유는 HLSL 문법에서 상수 버퍼용 레지스터의 접두사를 b로 정해 두었기 때문이다. 글자는 리소스의 종류, 숫자는 그 종류 안에서의 번호를 뜻한다.

| 접두사 | 연결할 대상 |
| --- | --- |
| b | 상수 버퍼 |
| t | 셰이더 리소스 뷰(SRV) |
| s | 샘플러 |
| u | 순서 없는 액세스 뷰(UAV) |

실제로 어떤 버퍼를 읽을지는 그리기 명령을 기록하면서 정한다. 그 연결을 위해 C++에서 루트 시그니처에 다음과 같은 루트 매개변수를 정의한다.

```cpp
CD3DX12_ROOT_PARAMETER rootParameters[1];
rootParameters[0].InitAsConstantBufferView(0);
```

여기서 0이 두 번 들어갔다. rootParameters의 0번 원소를 상수 버퍼 뷰로 사용하겠다는 것과, 그 뷰를 셰이더의 b0에 연결하겠다는 뜻이다. 이 설정을 포함한 루트 시그니처를 생성했다면 그리기 명령을 기록할 때 아래와 같이 사용할 수 있다.

```cpp
m_commandList->SetGraphicsRootSignature(m_rootSignature.Get());
m_commandList->SetGraphicsRootConstantBufferView(0, brightAddress);
m_commandList->DrawInstanced(3, 1, 0, 0);

m_commandList->SetGraphicsRootConstantBufferView(0, darkAddress);
m_commandList->DrawInstanced(3, 1, 3, 0);
```

위 예시에서는 정점 버퍼에 두 삼각형의 정점이 세 개씩 들어 있고, 밝기 1.0과 0.3을 각각 저장해 둔 두 상수 버퍼의 GPU 주소를 brightAddress와 darkAddress로 두었다. 같은 정점 버퍼에서 두 번째 삼각형은 3번 정점부터 읽는다.

그렇다면 셰이더에서 `register(b2)`를 사용하도록 바꾸면 [SetGraphicsRootConstantBufferView()의 첫 번째 인자](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12graphicscommandlist-setgraphicsrootconstantbufferview)에도 2를 넘겨야 할까?

`rootParameters[0].InitAsConstantBufferView(2)`로 설정해 루트 시그니처를 다시 생성했다면 첫 번째 인자는 여전히 0이다. 이 함수에 넘겨주는 값은 루트 매개변수 배열에서의 인덱스이기 때문이다.

## 2. 정적 샘플러 사용 예

```hlsl
Texture2D<float4> surfaceTexture : register(t0);
SamplerState surfaceSampler : register(s0);

float4 PSMain(float2 uv : TEXCOORD0) : SV_TARGET
{
    return surfaceTexture.Sample(surfaceSampler, uv);
}
```

텍스처를 읽는 셰이더는 위와 같이 t0에서 어느 이미지인지, s0에서 그 이미지를 어떻게 읽을지를 가져올 수 있다.

GPU가 Sample()을 실행하면 t0에 연결된 텍스처를 uv 위치에서 s0의 규칙에 따라 읽는다. 여기서 uv는 정점 셰이더에서 전달되어 삼각형 내부에서 보간된 텍스처 좌표이다.

아래는 앞의 상수 버퍼 예시와 별개로 텍스처 한 장을 읽기 위한 설정이다.

```cpp
CD3DX12_DESCRIPTOR_RANGE range;
range.Init(D3D12_DESCRIPTOR_RANGE_TYPE_SRV, 1, 0);

CD3DX12_ROOT_PARAMETER rootParameters[1];
rootParameters[0].InitAsDescriptorTable(1, &range);

CD3DX12_ROOT_SIGNATURE_DESC rootSignatureDesc;
CD3DX12_STATIC_SAMPLER_DESC sampler(
    0,  // 셰이더 레지스터 s0
    D3D12_FILTER_MIN_MAG_MIP_LINEAR,
    D3D12_TEXTURE_ADDRESS_MODE_CLAMP,  // U
    D3D12_TEXTURE_ADDRESS_MODE_CLAMP,  // V
    D3D12_TEXTURE_ADDRESS_MODE_CLAMP   // W
);

rootSignatureDesc.Init(
    _countof(rootParameters), rootParameters,
    1, &sampler,
    D3D12_ROOT_SIGNATURE_FLAG_ALLOW_INPUT_ASSEMBLER_INPUT_LAYOUT
);
```

range.Init()에 넘긴 세 인자는 순서대로 SRV, 한 개, 시작 레지스터 번호 0이다. 따라서 t0에 연결할 SRV 한 개를 디스크립터 테이블에 둔다.

sampler의 첫 번째 인자인 0은 HLSL의 `register(s0)`와 연결된다. 선형 필터를 사용하므로 텍셀 사이의 색을 보간한다. 좌표 처리 방식을 CLAMP로 지정했기 때문에 0~1 범위를 벗어난 좌표에서는 텍스처 가장자리의 색을 사용한다.

rootSignatureDesc.Init() 함수의 세 번째, 네 번째 인자인 1과 &sampler는 정적 샘플러 한 개와 그 설정의 주소이다. 이 설정으로 루트 시그니처를 생성하면 s0의 필터링과 좌표 처리 방식이 해당 객체에 포함된다. 실제 텍스처는 그리기 전에 셰이더가 볼 수 있는 디스크립터 힙을 설정하고 [SetGraphicsRootDescriptorTable()](https://learn.microsoft.com/en-us/windows/win32/api/d3d12/nf-d3d12-id3d12graphicscommandlist-setgraphicsrootdescriptortable)로 0번 루트 매개변수에 SRV의 GPU 디스크립터 핸들을 넘겨 연결한다.

## 3. HelloTriangle의 루트 시그니처

이제 [HelloTriangle의 LoadAssets()](https://github.com/microsoft/DirectX-Graphics-Samples/blob/68a2b1e97f71642924e74c7757ca21756ad221b5/Samples/Desktop/D3D12HelloWorld/src/HelloTriangle/D3D12HelloTriangle.cpp#L142-L152)로 돌아가 보자. 루트 매개변수와 정적 샘플러 개수에 모두 0을 넘긴다. 그렇다면 삼각형의 위치와 색은 어디서 가져온 걸까?

정점 버퍼는 IASetVertexBuffers()로 입력 어셈블러에 연결했다. 정점 셰이더는 여기서 POSITION과 COLOR를 받고 픽셀 셰이더는 보간된 색을 그대로 반환한다. 앞에서처럼 별도로 밝기 값을 읽거나 텍스처를 샘플링할 부분이 없기 때문에 [루트 시그니처](https://learn.microsoft.com/en-us/windows/win32/direct3d12/using-a-root-signature)의 매개변수를 비워 두어도 된다.

---

노션에 작성한 글을 바탕으로 예제와 설명을 AI의 도움을 받아 보완했다.

[← D3D12 Renderer](/portfolio/d3d12-renderer/#concepts)
