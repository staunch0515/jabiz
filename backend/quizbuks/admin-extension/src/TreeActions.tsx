import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import {
  Alert,
  AlertDescription,
  ApiError,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EXTENSION_NAMESPACE,
  Input,
  Label,
  notify,
} from '@jabiz/admin'
import { PATH } from './ids'
import { createTemplate, PLATFORM_ORIGINAL, TREES_KEY } from './trees-api'

const failureText = (error: unknown) => (error instanceof ApiError ? error.display : String(error))

/**
 * A new platform template (F-S3e, `qb.tree.platform.write`): its name in the platform's original language (Chinese,
 * whatever the interface's; the editor writes the translations); the map then opens
 * for its nodes. Another administrator reviews it. Q125c (the requester, 2026-12-13): Takers light every new template
 * (the choice of Sponsors as its lighters is gone with the Sponsors' challenges).
 */
export function CreateTemplateButton() {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const id = useId()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [missing, setMissing] = useState(false)
  const create = useMutation({
    // The platform's original language (QbTexts.PLATFORM_ORIGINAL), whatever the interface's.
    mutationFn: () => createTemplate({ [PLATFORM_ORIGINAL]: name.trim() }),
    onSuccess: (out) => {
      notify.success(t('trees.create.done'))
      void queryClient.invalidateQueries({ queryKey: TREES_KEY })
      navigate(`${PATH.tree(out.treeId)}?edit=1`)
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    setMissing(!name.trim())
    if (name.trim()) create.mutate()
  }
  return (
    <>
      <Button type="button" data-testid="tree-create" onClick={() => setOpen(true)}>{t('trees.create.action')}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-testid="tree-create-dialog">
          <form noValidate onSubmit={submit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t('trees.create.title')}</DialogTitle>
              <DialogDescription>{t('trees.create.hint')}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-name`}>{t('trees.create.name')}</Label>
              <Input id={`${id}-name`} value={name} required aria-invalid={missing ? true : undefined}
                aria-describedby={missing ? `${id}-name-error` : undefined} data-testid="tree-create-name"
                onChange={(event) => { setName(event.target.value); setMissing(false) }} />
              {missing && <p id={`${id}-name-error`} className="text-destructive text-sm">{t('trees.create.nameRequired')}</p>}
            </div>
            {create.isError && (
              <Alert variant="destructive"><AlertDescription>{failureText(create.error)}</AlertDescription></Alert>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t('trees.create.cancel')}</Button>
              <Button type="submit" disabled={create.isPending} data-testid="tree-create-submit">{t('trees.create.submit')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
