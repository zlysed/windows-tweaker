; Remove the "Start with Windows" entry on uninstall, but keep it across updates.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "WindowsTweaker"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "WindowsTweaker"
  ${endIf}
!macroend
