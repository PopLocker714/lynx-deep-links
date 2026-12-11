# @lynx-lab/deep-links

Доставляет Android App Links, iOS Universal Links и ссылки с пользовательскими
схемами в Lynx. Хост проверяет URL и выбирает маршрут приложения.

| Платформа | Подключение хоста |
|---|---|
| Android | Зарегистрируйте модуль через автолинковку Lynx или в builder экрана. Передавайте разрешённые ссылки из холодных и тёплых intent в очередь. |
| iOS | Установите pod и зарегистрируйте модуль в конфигурации экрана. Передавайте разрешённые URL из делегата приложения или сцены. |

Кандидат проверен с Lynx 4.2.0 и Sparkling 2.1.0-rc.36 (Lynx 3.9.0) на
Android 17 и симуляторе iOS 27. Холодный и тёплый вход по Universal Links
прошли ручную проверку на iPhone 11 с iOS 18.4.1 и Lynx 4.2.0. Работа
на минимальных версиях Android и iOS ещё не подтверждена.

[English](README.md)

## Установка

Установите кандидат в проект Lynx и пересоберите нативное
приложение.

```bash
bun add --exact @lynx-lab/deep-links@0.1.0-rc.1
```

На Android передайте проверенный URL в
`DeepLinksInbox.process().offer(url.toString())`. Для ручной регистрации
используйте `LynxDeepLinksModule.NAME` и `LynxDeepLinksModule.class`.
Достаточно одной регистрации модуля.

В Swift зарегистрируйте `LynxDeepLinksModule.self` в `LynxConfig` каждого
экрана-потребителя и передайте проверенный URL в
`LynxDeepLinksInbox.shared.enqueue(url)`.

Проверка схемы, хоста, порта и пути принадлежит приложению. Для HTTPS оно
настраивает intent filters на Android или Associated Domains на iOS и
публикует файлы подтверждения на своём домене.
[Android App Links](https://developer.android.com/training/app-links) ·
[iOS Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains)

## Получение ссылок

Подпишитесь один раз в корневом фоновом runtime и снимите подписку при его
уничтожении.

```tsx
import { useEffect } from '@lynx-js/react'
import { subscribeToDeepLinks } from '@lynx-lab/deep-links'

useEffect(() => {
    'background only'
    return subscribeToDeepLinks(async ({ id, url }) => {
        await routeIncomingLink(url, id)
    }, reportLinkFailure)
}, [])
```

`routeIncomingLink` и `reportLinkFailure` реализует приложение. Обрабатывайте
доставку идемпотентно по ID и исключайте входящие URL из логов. Успешный
обработчик подтверждает доставку. Если он завершился ошибкой, запись
остаётся до следующего уведомления или новой подписки. Очередь в памяти
хранит до 32 записей по порядку, отклоняет новые при переполнении и сбрасывается
при перезапуске процесса. Два самостоятельных открытия одинакового URL
получают разные ID. При переполнении регистрируйте отказ без входящего URL.
Если хост включает диагностику нативного моста, исключите payload ответов
`LynxDeepLinks.readPending`.

Подключайте одного доверенного фонового потребителя на процесс приложения.
Очередь общая для всех Lynx views, поэтому регистрируйте потребителя в
корневом view. Этот потребитель может читать и подтверждать записи вручную
через `readPendingLinks()` и `acknowledgeLink(id)`.
