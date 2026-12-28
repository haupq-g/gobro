# Gobro для Windows

## [Скачать Gobro 0.1.22 для Windows x64](https://github.com/haupq-g/gobro/releases/download/v0.1.22/Gobro-Setup-0.1.22.exe)

Запустите установщик или [скачайте ZIP без установки](https://github.com/haupq-g/gobro/releases/download/v0.1.22/gobro-0.1.22-win64.zip), распакуйте его и откройте `gobro.exe`.

[Страница выпуска](https://github.com/haupq-g/gobro/releases/tag/v0.1.22) · [Инструкция](app/ИНСТРУКЦИЯ.txt) · [Проверки и SHA-256](RELEASE.md) · [Все версии](https://github.com/haupq-g/gobro/releases)

Браузер для Windows x64 на Rust, Tauri и Microsoft Edge WebView2. На новой вкладке можно выбрать портрет героя, настроить пиксельный фон и собрать инвентарь из своих ссылок.

Это тестовая версия без цифровой подписи. Полная приёмка ещё идёт. Не используйте сборку для чувствительных данных.

## Запуск

1. Убедитесь, что установлен [WebView2 Runtime Evergreen x64](https://developer.microsoft.com/microsoft-edge/webview2/).
2. Запустите установщик или распакуйте ZIP в отдельную папку и откройте `gobro.exe`.
3. Нажмите шестерёнку в правом нижнем углу новой вкладки. Здесь можно настроить портрет, свечение и видимость часов, поиска и ссылок. Анимированные портреты берутся из локальных файлов Dota 2. Для обычного запуска игра не нужна.
4. Нажмите «+» под поиском и добавьте сайт. Перетаскивайте значки для изменения порядка. Меню «…» позволяет переименовать или удалить ссылку.
5. При воспроизведении звука в ряду вкладок появляется плеер. Нажмите на название, чтобы перейти к источнику. На SoundCloud и YouTube доступны кнопки переключения треков.

## Новое в 0.1.22

Gobro теперь скачивает установщики, ZIP, JAR и другие типы файлов. Для программ, архивов, неизвестных форматов и HTTP браузер показывает предупреждение. Сохранение требует подтверждения. Проверяйте источник и имя файла.

**Обновление с 0.1.21 и старше.** Если Gobro блокирует скачивание, откройте ссылку на установщик или ZIP в другом браузере. Закройте Gobro перед обновлением.

## Изменения в 0.1.21

- Четыре анимированных фона работают без Steam. Анимация продолжается, пока открыты настройки.
- Пазл открывает панель расширений под кнопкой. Можно проверить ссылку из магазина, подключить папку или создать своё расширение. Поддержка Manifest V3 частичная.
- В меню ☰ выберите «Перенос паролей», чтобы импортировать CSV. После проверки удалите файл с открытыми паролями.
- Звезда открывает веб-чат Brave Ask. Запросы обрабатывает внешний сервис.
- Обновлены SQLite и библиотека ZIP, ограничен доступ внешних вкладок к функциям приложения.

## Перенос вкладок

Потяните вкладку вниз, чтобы открыть её в отдельном окне. Подведите её к ряду вкладок другого окна gobro, чтобы вернуть в ряд. Можно повторять жест, удерживая кнопку мыши.

## Работа с браузером

| Клавиши | Действие |
| --- | --- |
| Ctrl+L | Выделить адрес |
| Ctrl+T | Открыть вкладку |
| Ctrl+1…8 | Перейти к вкладке по номеру |
| Ctrl+9 | Перейти к последней вкладке |
| Ctrl+Tab | Переключить вкладку |
| Ctrl+Shift+T | Восстановить закрытую вкладку |
| Ctrl+W | Закрыть вкладку |

Профиль хранится в `%LOCALAPPDATA%\local.gobro.browser`. Перед обновлением закройте все окна и сделайте резервную копию этой папки. При запуске новой версии используется тот же профиль. Автоматического обновления нет.

Об ошибках можно сообщить в [Issues](https://github.com/haupq-g/gobro/issues). Укажите версии Gobro, Windows и WebView2, шаги воспроизведения и ожидаемый результат. Не прикладывайте профиль, историю, cookie и личные адреса.

## Сборка из исходников

Понадобятся Windows x64, Visual Studio Build Tools с C++ и Windows SDK, Rust MSVC через rustup и WebView2. Версия Rust указана в [rust-toolchain.toml](app/rust-toolchain.toml). Команды для PowerShell из корня репозитория

```powershell
Set-Location app
cargo test --locked --target-dir ../probe/target
$env:RUSTFLAGS = "--remap-path-prefix=$HOME=/build"
cargo build --release --locked --target-dir ../probe/public
New-Item -ItemType Directory -Force ../probe/target/package
Copy-Item ../probe/public/release/gobro.exe, ИНСТРУКЦИЯ.txt, ui/Manrope-OFL.txt ../probe/target/package
```

Исполняемый файл будет в `probe/target/package`. Для проверки распакованного релиза вместо сборки можно положить содержимое ZIP в этот же каталог.

## Проверки

Запускайте из `app` на свободном рабочем столе. Тесты управляют окнами, вводом и фокусом. Нужен Python 3.11 или новее. Для проверки TLS нужен OpenSSL, для тестового ролика — FFmpeg. Сравнительные замеры требуют установленного Brave.

```powershell
New-Item -ItemType Directory -Force gen
ffmpeg -v error -y -f lavfi -i testsrc2=size=320x180:rate=15 -t 5 -c:v libvpx -deadline realtime gen/sample.webm
python runtime_test.py --release
python release_regression.py
python release_menus.py
python release_local.py
python release_migration.py
python release_policy.py
python release_pages.py gobro
```

## Ресурсы

Шрифт Manrope распространяется по [SIL Open Font License](app/ui/Manrope-OFL.txt). Dota 2 и связанные с ней изображения принадлежат Valve. Gobro — независимый проект, не связанный с Valve или Brave.

