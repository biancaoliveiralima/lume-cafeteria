# Lume Café & Padaria

Site de uma página para uma cafeteria e padaria artesanal, com vídeo de abertura que acompanha a rolagem, grãos de café em 3D, cardápio com sacola e reserva de mesa pelo WhatsApp.

> A Lume é uma **marca conceitual**, criada para este projeto. Preços, horários, endereço e telefone são exemplos. As fotos e o vídeo da abertura foram gerados com inteligência artificial.

![Abertura do site: caneca de vidro com latte sobre um pedestal de mármore](assets/media/hero/poster.webp)

## O que o site tem

- **Abertura em vídeo:** os textos mudam em capítulos conforme a pessoa rola a página.
- **Grãos em 3D:** ao escolher a torra clara, média ou escura, os grãos e a descrição do sabor mudam.
- **Cardápio com filtros:** padaria, confeitaria e cafés.
- **Sacola de pedidos:** soma o total, deixa escolher o horário de retirada e monta a mensagem para o WhatsApp. Os itens ficam guardados no navegador.
- **Reserva de mesa:** dia, horário, número de pessoas e observações, também com a mensagem pronta para o WhatsApp.
- **Aberto ou fechado:** o aviso segue o horário de São Paulo.
- **Um dia na Lume:** a rotina da casa contada em quatro momentos, com fotos.

O site não faz cobranças: pedidos e reservas são enviados por mensagem.

## Cuidados no desenvolvimento

- Layout adaptado para celular, tablet e computador.
- Animações reduzidas para quem ativa essa preferência no aparelho.
- Descrições nas imagens e nos botões para leitores de tela.
- Imagens em WebP, com carregamento sob demanda nas fotos das seções.

## Tecnologias

- HTML, CSS e JavaScript, sem framework
- [Three.js](https://threejs.org/) para os grãos em 3D
- [GSAP e ScrollTrigger](https://gsap.com/) para as animações de rolagem
- [Lenis](https://github.com/darkroomengineering/lenis) para a rolagem suave
- Fontes Fraunces e Manrope, do Google Fonts

## Como abrir

Baixe o projeto e abra o arquivo `index.html` no navegador. Não precisa instalar nada, mas é preciso ter internet para carregar as bibliotecas e as fontes.

## Organização das pastas

```
index.html          página do site
assets/
  css/style.css     estilos
  js/main.js        interações, cardápio, sacola e reserva
  media/            fotos e vídeo
```

---

Desenvolvido por **Bynext Soluções Digitais**.
