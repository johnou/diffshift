import { analyze, type Input } from './analyze'
self.onmessage = (event: MessageEvent<Input[]>) => self.postMessage(event.data.flatMap(analyze))
