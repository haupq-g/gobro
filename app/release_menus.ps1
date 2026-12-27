param([long]$Handle,[int]$Width)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
$root=[Windows.Automation.AutomationElement]::FromHandle([intptr]$Handle)
$scope=[Windows.Automation.TreeScope]::Descendants
function Find-TestControl($id) {
    $root.FindFirst($scope,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::AutomationIdProperty,$id))
}
function Invoke-TestControl($id) {
    for($i=0;$i -lt 15;$i++){
        $control=Find-TestControl $id
        if($control){break}
        Start-Sleep -Milliseconds 100
    }
    if(!$control){throw "Missing $id"}
    $patterns=$control.GetSupportedPatterns().ProgrammaticName
    Write-Output "invoke $id $patterns"
    if($patterns -contains 'InvokePatternIdentifiers.Pattern'){
        $control.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
    }else{
        $control.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    }
    Start-Sleep -Milliseconds 300
}
foreach($id in 'manageTab','listTabs','pdf','visits','books','reading','transfers','launch','filtering','engine','cleanup','about','look'){
    Invoke-TestControl menu
    Invoke-TestControl $id
    if(!(Find-TestControl dismiss) -or (Find-TestControl newPrivate)){throw "Did not enter $id"}
    if($id -eq 'look' -and $Width -eq 540){
        $clock=$root.FindFirst($scope,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty,'Часы и дата'))
        $clock.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern).Toggle()
        Invoke-TestControl applyHero
    }else{Invoke-TestControl dismiss}
    if(Find-TestControl dismiss){throw "Did not close $id"}
    Write-Output "PASS $Width $id"
}
