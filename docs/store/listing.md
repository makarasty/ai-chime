# Chrome Web Store listing

What to paste into the [developer dashboard](https://chrome.google.com/webstore/devconsole). The name and the short description come from the extension itself, in both languages.

Pictures: `screenshot-1.png`, `screenshot-2.png`, small promo tile `tile.png`. Homepage and support: `https://github.com/makarasty/ai-chime` and `https://github.com/makarasty/ai-chime/issues`.

## Description, English

You ask ChatGPT something long, switch to another tab and forget about it. AI Chime rings when the answer is ready.

It works on ChatGPT, Claude, Gemini, Grok and DeepSeek, also while the chat is in a background tab and many others are open.

What you can set:
• the sound: kalimba, marimba, singing bowl, harp, vibraphone, electric piano, little bell, soft chord, or a file of your own
• a sound of its own for each site, so you hear who has finished
• the volume
• reading aloud: the extension presses the site's own read-aloud button for you, and rings if there is none
• whether to ring while you are looking at that chat

It stays quiet when you stop an answer yourself, and rings once when several chats finish together.

Is it safe? It runs only on those five sites. It looks for the "stop" button there, and when the button goes, the answer is done. Your chats are not saved or sent anywhere: there is no server to send them to. The code is open, and you can read all of it at github.com/makarasty/ai-chime.

Sites change their pages now and then. If yours has stopped ringing, write at github.com/makarasty/ai-chime/issues.

AI Chime is not made by or connected with OpenAI, Anthropic, Google, xAI or DeepSeek.

## Description, Russian

Вы задаёте ChatGPT длинный вопрос, уходите в другую вкладку и забываете о нём. AI Chime позвонит, когда ответ готов.

Работает в ChatGPT, Claude, Gemini, Grok и DeepSeek, в том числе когда чат в фоновой вкладке, а рядом открыто много других.

Что можно настроить:
• звук: калимба, маримба, поющая чаша, арфа, вибрафон, электропиано, колокольчик, мягкий аккорд или ваш файл
• свой звук для каждого сайта: слышно, кто именно дописал
• громкость
• чтение вслух: расширение само нажмёт кнопку озвучки на сайте, а если её нет, позвонит
• звонить ли, когда этот чат открыт перед вами

Если вы сами остановили ответ, расширение промолчит. Если несколько чатов закончили вместе, позвонит один раз.

Это безопасно? Расширение работает только на этих пяти сайтах. Оно ищет там кнопку «Стоп»: кнопка пропала, значит, ответ готов. Переписка никуда не сохраняется и не отправляется, сервера у расширения нет. Код открыт, его можно прочитать целиком: github.com/makarasty/ai-chime.

Сайты иногда меняют свои страницы. Если на вашем звонок пропал, напишите: github.com/makarasty/ai-chime/issues.

AI Chime не связан с OpenAI, Anthropic, Google, xAI и DeepSeek.

## Privacy tab

**Single purpose.** Tells the user that an AI chat has finished its answer, by playing a sound or pressing the site's own read-aloud button.

**storage.** Keeps the user's settings and their own sound file on their computer.

**offscreen.** Plays the sound. A service worker cannot play audio, so an offscreen document does.

**scripting.** Starts the extension in chat tabs that were already open when it was installed or updated, so that they need no reload.

**Host permissions.** The five chat sites. The extension has to see their "stop" button disappear to know that the answer has ended. It runs on no other site.

**Remote code.** No. All code is in the package.

**Data usage.** Nothing is collected: no box is ticked. All three statements are true and can be certified.

**Privacy policy.** `https://github.com/makarasty/ai-chime/blob/main/PRIVACY.md`
