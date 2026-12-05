import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ProfileTransfer, type ProfileTransferControls } from './ProfileTransfer'

interface TransferTools {
  profile: RefObject<ProfileTransferControls | null>
  profileExporting: boolean
}

const Tools = createContext<TransferTools | null>(null)

/**
 * The profile package (Q100): its dialogs and file choice are mounted once here; the page's 导出 / 导入 line reaches
 * them through {@link useTransferTools}.
 */
export function TransferTools({ children }: { children: ReactNode }) {
  const profile = useRef<ProfileTransferControls>(null)
  const [profileExporting, setProfileExporting] = useState(false)
  return (
    <Tools.Provider value={{ profile, profileExporting }}>
      <ProfileTransfer controls={profile} onExporting={setProfileExporting} />
      {children}
    </Tools.Provider>
  )
}

/** The profile package's controls (Q119g: the profile package card of "Sponsor profile"); null outside {@link TransferTools}. */
export function useTransferTools() {
  return useContext(Tools)
}
