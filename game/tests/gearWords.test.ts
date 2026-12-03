import { describe, expect, it } from 'vitest'
import { colourName, gearWords, headwearColourLabel, rideIcon, ridingLine } from '../src/ui/gearWords'

describe('Rider & gear wording', () => {
  it('calls the gear a board on a snowboard and skis otherwise', () => {
    expect(gearWords('snowboard')).toMatchObject({ section: 'Snowboard', colour: 'Board colour', graphic: 'Board graphic' })
    expect(gearWords('skis')).toMatchObject({ section: 'Skis', colour: 'Ski colour', graphic: 'Ski graphic' })
  })

  it('says what the rider is on in one line', () => {
    expect(ridingLine('skis', 'Park twin')).toBe('Skis · Park twin')
    expect(ridingLine('snowboard', 'Snowboard')).toBe('Snowboard')
  })

  it('names the headwear colour row after what is worn', () => {
    expect(headwearColourLabel('helmet')).toBe('Helmet colour')
    expect(headwearColourLabel('beanie')).toBe('Beanie colour')
    expect(headwearColourLabel('cap')).toBe('Cap colour')
    expect(headwearColourLabel('visor')).toBe('Helmet colour')
    expect(headwearColourLabel('pom')).toBe('Beanie colour')
    expect(headwearColourLabel('bucket')).toBe('Hat colour')
  })

  it('names palette colours and falls back to the hex', () => {
    expect(colourName('#D42A2F')).toBe('Red')
    expect(colourName('#123456')).toBe('#123456')
  })

  it('draws a different picture for skis and for a board', () => {
    expect(rideIcon('skis')).toContain('<svg')
    expect(rideIcon('skis')).not.toBe(rideIcon('snowboard'))
  })
})
