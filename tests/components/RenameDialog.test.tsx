import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import RenameDialog from '../../src/components/RenameDialog'

describe('RenameDialog Component', () => {
  it('returns null when closed', () => {
    render(
      <RenameDialog isOpen={false} currentName="photo.jpg" onSubmit={vi.fn()} onClose={vi.fn()} />,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('pre-fills currentName, focuses input, and selects only the basename', () => {
    render(
      <RenameDialog isOpen currentName="vacation.sunset.png" onSubmit={vi.fn()} onClose={vi.fn()} />,
    )

    const input = screen.getByRole('textbox', { name: 'New file name' }) as HTMLInputElement
    expect(input.value).toBe('vacation.sunset.png')
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe('vacation.sunset'.length)
  })

  it('selects full name when there is no extension or leading dot only', () => {
    const { rerender } = render(
      <RenameDialog isOpen currentName="README" onSubmit={vi.fn()} onClose={vi.fn()} />,
    )

    let input = screen.getByRole('textbox', { name: 'New file name' }) as HTMLInputElement
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe('README'.length)

    rerender(<RenameDialog isOpen currentName=".gitignore" onSubmit={vi.fn()} onClose={vi.fn()} />)
    input = screen.getByRole('textbox', { name: 'New file name' }) as HTMLInputElement
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe('.gitignore'.length)
  })

  it('submits trimmed name and closes when onSubmit returns null', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    const onClose = vi.fn()
    render(<RenameDialog isOpen currentName="photo.jpg" onSubmit={onSubmit} onClose={onClose} />)

    const input = screen.getByRole('textbox', { name: 'New file name' })
    fireEvent.change(input, { target: { value: '  renamed-photo.jpg  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))

    expect(onSubmit).toHaveBeenCalledWith('renamed-photo.jpg')
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1)
    })
  })

  it('displays inline error and stays open when onSubmit returns an error string', async () => {
    const onSubmit = vi.fn().mockResolvedValue('A file with that name already exists.')
    const onClose = vi.fn()
    render(<RenameDialog isOpen currentName="photo.jpg" onSubmit={onSubmit} onClose={onClose} />)

    const input = screen.getByRole('textbox', { name: 'New file name' })
    fireEvent.change(input, { target: { value: 'existing.jpg' } })
    fireEvent.submit(input.closest('form')!)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A file with that name already exists.',
    )
    expect(onClose).not.toHaveBeenCalled()
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })

  it('supports synchronous onSubmit return values', () => {
    const onSubmit = vi.fn().mockReturnValue(null)
    const onClose = vi.fn()
    render(<RenameDialog isOpen currentName="photo.jpg" onSubmit={onSubmit} onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    expect(onSubmit).toHaveBeenCalledWith('photo.jpg')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('disables submit when trimmed input is empty', () => {
    render(<RenameDialog isOpen currentName="photo.jpg" onSubmit={vi.fn()} onClose={vi.fn()} />)

    const input = screen.getByRole('textbox', { name: 'New file name' })
    const submitBtn = screen.getByRole('button', { name: 'Rename' })
    expect(submitBtn).toBeEnabled()

    fireEvent.change(input, { target: { value: '   ' } })
    expect(submitBtn).toBeDisabled()
  })
})
