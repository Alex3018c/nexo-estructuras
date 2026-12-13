function Set-FloorMeshSize([double]$Size){
 $table='Analysis Options - Automatic Mesh Settings for Floors'
 $version=0;$rows=0;[string[]]$columns=@();[string[]]$values=@()
 Check ($sap.DatabaseTables.GetTableForEditingArray($table,'',[ref]$version,[ref]$columns,[ref]$rows,[ref]$values)) 'ReadMeshSettings'
 $index=[Array]::IndexOf($columns,'MaxMeshSize')
 if($rows -ne 1 -or $index -lt 0){throw 'Tabla de mallado inesperada.'}
 $values[$index]=$Size.ToString([Globalization.CultureInfo]::InvariantCulture)
 Check ($sap.DatabaseTables.SetTableForEditingArray($table,[ref]$version,[ref]$columns,1,[ref]$values)) 'WriteMeshSettings'
 $fatal=0;$errors=0;$warnings=0;$infos=0;$log=''
 Check ($sap.DatabaseTables.ApplyEditedTables($true,[ref]$fatal,[ref]$errors,[ref]$warnings,[ref]$infos,[ref]$log)) 'ApplyMeshSettings'
 if($fatal -or $errors){throw $log}
 Near 'MaxMeshSize' (Read-FloorMeshSize) $Size
}

function Read-FloorMeshSize {
 $table='Analysis Options - Automatic Mesh Settings for Floors'
 $version=0
 [string[]]$request=@('MaxMeshSize');$rows=0;[string[]]$included=@();[string[]]$saved=@()
 Check ($sap.DatabaseTables.GetTableForDisplayArray($table,[ref]$request,'',[ref]$version,[ref]$included,[ref]$rows,[ref]$saved)) 'VerifyMeshSettings'
 if($rows -ne 1 -or $included -notcontains 'MaxMeshSize'){throw 'Falta lectura del tamaño de malla.'}
 [double]::Parse($saved[[Array]::IndexOf($included,'MaxMeshSize')],[Globalization.CultureInfo]::InvariantCulture)
}
