import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import ExifPanel, { type ExifData } from '../../src/components/ExifPanel'
import {
  formatAperture,
  formatCameraName,
  formatColorProfile,
  formatExposureBias,
  formatFocalLength,
  formatShutterSpeed,
} from '../../src/utils/exif'
import type { ImageItem } from '../../src/types'

const sampleImage: ImageItem = {
  path: '/photos/DSC01234.JPG',
  name: 'DSC01234.JPG',
  size: 4_194_304,
  modifiedTime: 1704067200000,
  width: 6000,
  height: 4000,
  resolution: 24_000_000,
  mimeType: 'image/jpeg',
  isAnimated: false,
}

const fullExif: ExifData = {
  make: 'SONY',
  model: 'ILCE-7M4',
  lens: 'FE 35mm F1.4 GM',
  focalLength: 35,
  focalLength35mm: 52,
  aperture: 2.8,
  shutterSpeed: 0.002,
  iso: 400,
  exposureBias: 0.7,
  dateTaken: '2024-05-10T14:30:00Z',
  colorSpace: 'sRGB',
  orientation: 1,
}

describe('ExifPanel formatters', () => {
  it('formats shutter speeds as fractions or seconds', () => {
    expect(formatShutterSpeed(0.002)).toBe('1/500s')
    expect(formatShutterSpeed(0.5)).toBe('1/2s')
    expect(formatShutterSpeed(2)).toBe('2s')
    expect(formatShutterSpeed(0.3)).toBe('0.3s')
    expect(formatShutterSpeed(0)).toBe('')
    expect(formatShutterSpeed(-1)).toBe('')
  })

  it('formats aperture f-numbers', () => {
    expect(formatAperture(2.8)).toBe('f/2.8')
    expect(formatAperture(8)).toBe('f/8')
    expect(formatAperture(1.4)).toBe('f/1.4')
    expect(formatAperture(0)).toBe('')
  })

  it('formats focal lengths with optional 35mm equivalent', () => {
    expect(formatFocalLength(50)).toBe('50mm')
    expect(formatFocalLength(50, 50)).toBe('50mm')
    expect(formatFocalLength(35, 52)).toBe('35mm (52mm eq.)')
    expect(formatFocalLength(35, null)).toBe('35mm')
    expect(formatFocalLength(0)).toBe('')
  })

  it('formats exposure bias with explicit sign', () => {
    expect(formatExposureBias(0)).toBe('0 EV')
    expect(formatExposureBias(-0)).toBe('0 EV')
    expect(formatExposureBias(0.7)).toBe('+0.7 EV')
    expect(formatExposureBias(-1)).toBe('-1 EV')
  })

  it('formats camera names without duplicating make inside model', () => {
    expect(formatCameraName('SONY', 'ILCE-7M4')).toBe('SONY ILCE-7M4')
    expect(formatCameraName('Apple', 'Apple iPhone 15 Pro')).toBe('Apple iPhone 15 Pro')
    expect(formatCameraName('canon', 'Canon EOS R5')).toBe('Canon EOS R5')
    expect(formatCameraName(null, 'X-T5')).toBe('X-T5')
    expect(formatCameraName('Fujifilm', null)).toBe('Fujifilm')
    expect(formatCameraName(null, null)).toBe('')
  })

  it('formats color profiles mapping known shorthand labels', () => {
    expect(formatColorProfile('sP3C')).toBe('Display P3')
    expect(formatColorProfile(' sP3C ')).toBe('Display P3')
    expect(formatColorProfile('sRGB')).toBe('sRGB')
    expect(formatColorProfile('Adobe RGB')).toBe('Adobe RGB')
    expect(formatColorProfile('   ')).toBe('')
  })
})

describe('ExifPanel component', () => {
  it('returns null when closed or when image is null', () => {
    const { container, rerender } = render(
      <ExifPanel image={sampleImage} exif={fullExif} isOpen={false} onClose={vi.fn()} />,
    )
    expect(container.querySelector('.exif-panel')).not.toBeInTheDocument()

    rerender(<ExifPanel image={null} exif={fullExif} isOpen={true} onClose={vi.fn()} />)
    expect(container.querySelector('.exif-panel')).not.toBeInTheDocument()
  })

  it('renders exposure pills, camera metadata, file section, and handles close click', () => {
    const onClose = vi.fn()
    render(<ExifPanel image={sampleImage} exif={fullExif} isOpen={true} onClose={onClose} />)

    expect(screen.getByRole('complementary', { name: 'Photo information' })).toBeInTheDocument()
    expect(screen.getByText('Photo Info')).toBeInTheDocument()

    // Exposure summary pills
    expect(screen.getByText('35mm')).toBeInTheDocument()
    expect(screen.getByText('f/2.8')).toBeInTheDocument()
    expect(screen.getByText('1/500s')).toBeInTheDocument()
    expect(screen.getByText('ISO 400')).toBeInTheDocument()

    // Camera details
    expect(screen.getByText('SONY ILCE-7M4')).toBeInTheDocument()
    expect(screen.getByText('FE 35mm F1.4 GM')).toBeInTheDocument()
    expect(screen.getByText('35mm (52mm eq.)')).toBeInTheDocument()
    expect(screen.getByText('+0.7 EV')).toBeInTheDocument()
    expect(screen.getByText('sRGB')).toBeInTheDocument()

    // File details
    expect(screen.getByText('DSC01234.JPG')).toBeInTheDocument()
    expect(screen.getByText('6000 × 4000')).toBeInTheDocument()
    expect(screen.getByText('4.0 MB')).toBeInTheDocument()
    expect(screen.getByText('image/jpeg')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close photo info' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows loading state while reading EXIF and still displays file metadata', () => {
    render(<ExifPanel image={sampleImage} exif={null} isLoading isOpen={true} onClose={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent('Reading EXIF…')
    expect(screen.queryByText('No EXIF camera metadata')).not.toBeInTheDocument()
    expect(screen.getByText('DSC01234.JPG')).toBeInTheDocument()
  })

  it('shows fallback note when exif is null or has no camera fields', () => {
    const { rerender } = render(
      <ExifPanel image={sampleImage} exif={null} isOpen={true} onClose={vi.fn()} />,
    )
    expect(screen.getByText('No EXIF camera metadata')).toBeInTheDocument()

    const emptyExif: ExifData = {
      make: null,
      model: null,
      lens: null,
      focalLength: null,
      focalLength35mm: null,
      aperture: null,
      shutterSpeed: null,
      iso: null,
      exposureBias: null,
      dateTaken: null,
      colorSpace: null,
      orientation: null,
    }
    rerender(<ExifPanel image={sampleImage} exif={emptyExif} isOpen={true} onClose={vi.fn()} />)
    expect(screen.getByText('No EXIF camera metadata')).toBeInTheDocument()
    expect(screen.getByText('DSC01234.JPG')).toBeInTheDocument()
  })

  it('stops pointerDown and doubleClick propagation to avoid triggering stage gestures', () => {
    const onPointerDown = vi.fn()
    const onDoubleClick = vi.fn()
    const { container } = render(
      <div onPointerDown={onPointerDown} onDoubleClick={onDoubleClick}>
        <ExifPanel image={sampleImage} exif={fullExif} isOpen={true} onClose={vi.fn()} />
      </div>,
    )

    const panel = container.querySelector('.exif-panel')!
    fireEvent.pointerDown(panel)
    fireEvent.doubleClick(panel)
    expect(onPointerDown).not.toHaveBeenCalled()
    expect(onDoubleClick).not.toHaveBeenCalled()
  })
})
