import { screen } from './screen'
import { calendar, ancient } from './calculate'
import { scan } from './traffic'
self.onmessage = ({ data: x }) => {
  try {
    self.postMessage({
      rows:
        x.topic === 'conjunctions'
          ? screen(x.entries, x.time)
          : x.topic === 'traffic'
            ? scan(x.entries, x.ids, x.time)
            : x.topic === 'history'
              ? ancient()
              : calendar(x.time, x.observer, x.topic === 'calendar'),
    })
  } catch {
    self.postMessage({ error: true })
  }
}
