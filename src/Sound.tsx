import { useEffect, useRef, useState } from 'react'
import { Check, FileAudio, Play, Search, Square, Volume2, X } from 'lucide-react'
import { AlertLine, HintButton, useT } from './ui.tsx'
import { soundEntries, soundPreviewPath, validSoundId, type SoundEntry } from './soundCatalog.ts'
import './sound.css'

type Playback = { id: string; player: HTMLAudioElement; objectUrl?: string }

export function Sound({
  id,
  setId,
  numeric,
  options,
  clips,
  addClips,
}: {
  id: string
  setId: (s: string) => void
  numeric: boolean
  options: string[]
  clips: Map<string, File>
  addClips: (files: File[]) => void
}) {
  const t = useT(),
    audio = useRef<HTMLInputElement>(null),
    list = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [playing, setPlaying] = useState<string | null>(null)
  const [error, setError] = useState('')
  const active = useRef<Playback | null>(null)

  function dispose() {
    const playback = active.current
    active.current = null
    if (!playback) return
    const { player, objectUrl } = playback
    player.onended = null
    player.onerror = null
    player.pause()
    player.removeAttribute('src')
    player.load()
    if (objectUrl) URL.revokeObjectURL(objectUrl)
  }
  useEffect(() => {
    setPlaying(null)
    setError('')
    return dispose
  }, [id, clips])

  function stop() {
    dispose()
    setPlaying(null)
  }
  function choose(candidate: string) {
    if (candidate === id || !validSoundId(candidate, numeric)) return
    stop()
    setError('')
    setId(candidate)
  }
  function canPlay(candidate: string) {
    return !!candidate && (clips.has(candidate) || (!numeric && !!soundPreviewPath(candidate)))
  }
  async function play(candidate: string) {
    if (active.current?.id === candidate) {
      stop()
      return
    }
    stop()
    setError('')
    if (!canPlay(candidate)) return
    const file = clips.get(candidate)
    const preview = numeric ? undefined : soundPreviewPath(candidate)
    const objectUrl = file ? URL.createObjectURL(file) : undefined
    const src = objectUrl ?? new URL('sound-previews/' + preview!, document.baseURI).href
    const player = new Audio()
    const playback = { id: candidate, player, objectUrl }
    active.current = playback
    const fail = () => {
      // A late promise/event from a previous selection cannot interrupt the current preview.
      if (active.current !== playback) return
      stop()
      setError(t('Не удалось воспроизвести звук: ', 'Could not play sound: ') + candidate)
    }
    player.onended = () => {
      if (active.current === playback) stop()
    }
    player.onerror = fail
    player.src = src
    setPlaying(candidate)
    try {
      await player.play()
    } catch {
      fail()
    }
  }

  const noSound = t('Без звука', 'No sound')
  const entries = soundEntries(id, options, clips.keys(), numeric)
  const needle = query.trim().toLocaleLowerCase()
  const label = (entry: SoundEntry) => (entry.id ? entry.label : noSound)
  const visible = entries.filter(
    (entry) => !needle || `${label(entry)} ${entry.id}`.toLocaleLowerCase().includes(needle),
  )
  const selectedPlaying = id !== '' && playing === id
  const availableCount = entries.filter((entry) => canPlay(entry.id)).length

  return (
    <div className="form sound-editor">
      <div className="soundLine">
        <label className="field">
          {numeric ? t('ID звука', 'Sound ID') : t('Звук сообщения', 'Message sound')}
          <input
            type="text"
            maxLength={1024}
            value={id}
            onChange={(e) => choose(e.target.value)}
            placeholder={noSound}
            spellCheck={false}
          />
        </label>
        <HintButton label={t('Убрать звук', 'Remove sound')} disabled={!id} onClick={() => choose('')}>
          <X />
        </HintButton>
        <button className="outline" type="button" disabled={!canPlay(id)} onClick={() => void play(id)}>
          {selectedPlaying ? <Square /> : <Play />}
          {selectedPlaying ? t('Стоп', 'Stop') : t('Слушать', 'Play')}
        </button>
      </div>
      <div className="sound-library">
        <div className="sound-library-heading">
          <b>{t('Каталог звуков', 'Sound catalog')}</b>
          <small>
            {t('С аудио:', 'With audio:')} {availableCount}
          </small>
        </div>
        <div className="sound-search query">
          <Search />
          <input
            type="text"
            value={query}
            aria-label={t('Поиск звуков', 'Search sounds')}
            placeholder={t('Поиск по названию или ID', 'Search by name or ID')}
            spellCheck={false}
            onChange={(e) => {
              setQuery(e.target.value)
              if (list.current) list.current.scrollTop = 0
            }}
          />
          {query && (
            <HintButton
              label={t('Очистить поиск', 'Clear search')}
              onClick={() => {
                setQuery('')
                if (list.current) list.current.scrollTop = 0
              }}
            >
              <X />
            </HintButton>
          )}
        </div>
        <div
          className="sound-items"
          ref={list}
          role="group"
          aria-label={t('Доступные звуки', 'Available sounds')}
        >
          {visible.map((entry) => {
            const selected = id === entry.id
            const isPlaying = playing === entry.id
            const playable = canPlay(entry.id)
            const action = isPlaying ? t('Остановить', 'Stop') : t('Прослушать', 'Listen to')
            return (
              <div className={'sound-item' + (selected ? ' selected' : '')} key={entry.id}>
                <HintButton
                  className={'sound-preview' + (isPlaying ? ' playing' : '')}
                  label={
                    playable
                      ? `${action} ${entry.id}`
                      : t('Нет записи для прослушивания', 'No preview audio')
                  }
                  disabled={!playable}
                  aria-pressed={isPlaying}
                  onClick={() => void play(entry.id)}
                >
                  {isPlaying ? <Square /> : <Play />}
                </HintButton>
                <button
                  className="sound-choice"
                  type="button"
                  title={entry.id || noSound}
                  aria-pressed={selected}
                  onClick={() => choose(entry.id)}
                >
                  <span className="sound-description">
                    <span>{label(entry)}</span>
                    {entry.id && <small>{entry.id}</small>}
                  </span>
                  {entry.id && clips.has(entry.id) && (
                    <small className="sound-badge">{t('Локальный', 'Local')}</small>
                  )}
                  {entry.id && !playable && (
                    <small className="sound-badge">{t('Без записи', 'No preview')}</small>
                  )}
                  <span className="sound-selected-mark">{selected && <Check />}</span>
                </button>
              </div>
            )
          })}
          {!visible.length && <p className="sound-empty">{t('Звуки не найдены.', 'No sounds found.')}</p>}
        </div>
      </div>
      <div className="sound-library-footer">
        <small aria-live="polite">
          {playing !== null ? (
            <>
              <Volume2 /> {playing}
            </>
          ) : (
            t('В DAT сохраняется только ID звука.', 'Only the sound ID is saved to the DAT.')
          )}
        </small>
        <input
          ref={audio}
          type="file"
          multiple
          hidden
          accept="audio/*,.ogg,.wav,.mp3"
          aria-label="Audio"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            addClips(files)
            if (!id && files.length === 1) {
              const name = files[0].name.replace(/\.[^.]+$/, '')
              if (validSoundId(name, numeric)) choose(name)
            }
            e.target.value = ''
          }}
        />
        <button
          className="outline"
          type="button"
          title={t(
            'Имя файла без расширения используется как ID звука',
            'The filename without extension is used as the sound ID',
          )}
          onClick={() => audio.current?.click()}
        >
          <FileAudio />
          {t('Добавить аудио', 'Add audio')}
        </button>
      </div>
      <AlertLine msg={error} />
    </div>
  )
}
