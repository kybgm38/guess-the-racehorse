param(
    [string]$WorkbookPath = (Join-Path $PSScriptRoot 'data\赛马一级赛事三语数据.xlsx'),
    [string]$OutputPath = (Join-Path $PSScriptRoot 'data\race-data.js')
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression

$spreadsheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
$documentRelationsNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
$packageRelationsNs = 'http://schemas.openxmlformats.org/package/2006/relationships'
$culture = [Globalization.CultureInfo]::InvariantCulture

function Read-XmlPart($archive, [string]$path) {
    $entry = $archive.GetEntry($path)
    if ($null -eq $entry) { throw "工作簿缺少结构文件 $path。" }

    $stream = $entry.Open()
    try {
        $settings = [Xml.XmlReaderSettings]::new()
        $settings.DtdProcessing = [Xml.DtdProcessing]::Prohibit
        $reader = [Xml.XmlReader]::Create($stream, $settings)
        try {
            $document = [Xml.XmlDocument]::new()
            $document.Load($reader)
            return ,$document
        } finally {
            $reader.Dispose()
        }
    } finally {
        $stream.Dispose()
    }
}

function Get-XmlNamespaces($document) {
    $prefixes = [Xml.XmlNamespaceManager]::new($document.NameTable)
    $prefixes.AddNamespace('s', $spreadsheetNs)
    $prefixes.AddNamespace('r', $packageRelationsNs)
    return ,$prefixes
}

function Read-SpreadsheetText($node, $prefixes) {
    $parts = $node.SelectNodes('s:t | s:r/s:t', $prefixes)
    return ($parts | ForEach-Object { $_.InnerText }) -join ''
}

function Read-CellValue($cell, $prefixes, $sharedStrings) {
    $type = $cell.GetAttribute('t')
    if ($type -eq 'inlineStr') {
        $inline = $cell.SelectSingleNode('s:is', $prefixes)
        if ($null -ne $inline) { return Read-SpreadsheetText $inline $prefixes }
    }
    $value = $cell.SelectSingleNode('s:v', $prefixes)
    if ($null -eq $value -or $type -eq 'e') { return $null }
    $text = $value.InnerText
    if ($type -eq 's') { return $sharedStrings[[int]$text] }
    if ($type -eq 'b') { return $text -eq '1' }
    if ($type -in @('d', 'str')) { return $text }
    if ($text -eq '') { return $null }
    return [double]::Parse($text, $culture)
}

function Read-WorksheetTable($archive, $sheets, $sharedStrings, [bool]$date1904, $definition) {
    if (!$sheets.ContainsKey($definition.Name)) { throw "缺少工作表「$($definition.Name)」。" }
    $document = Read-XmlPart $archive $sheets[$definition.Name]
    $prefixes = Get-XmlNamespaces $document
    $headers = $null
    $records = [Collections.Generic.List[object]]::new()

    foreach ($row in $document.SelectNodes('/s:worksheet/s:sheetData/s:row', $prefixes)) {
        $cells = $row.SelectNodes('s:c', $prefixes)
        if ($null -eq $headers) {
            if ([int]$row.GetAttribute('r') -gt 12) {
                throw "工作表「$($definition.Name)」缺少所需的表头。"
            }
            $positions = @{}
            foreach ($cell in $cells) {
                $label = [string](Read-CellValue $cell $prefixes $sharedStrings)
                if ($label) { $positions[$label.Trim()] = $cell.GetAttribute('r') -replace '\d+$' }
            }
            $missing = @($definition.Required | Where-Object { !$positions.ContainsKey($_) })
            if ($missing.Count) { continue }

            $headers = @{}
            for ($i = 0; $i -lt $definition.Columns.Count; $i++) {
                $name = $definition.Columns[$i]
                if ($positions.ContainsKey($name)) { $headers[$positions[$name]] = $i }
            }
            continue
        }

        $record = [object[]]::new($definition.Columns.Count)
        foreach ($cell in $cells) {
            $column = $cell.GetAttribute('r') -replace '\d+$'
            if (!$headers.ContainsKey($column)) { continue }
            $index = $headers[$column]
            $value = Read-CellValue $cell $prefixes $sharedStrings
            if ($value -is [double] -and $definition.Columns[$index] -in @('レース日付', '比赛日期')) {
                $date = if ($date1904) { [datetime]::new(1904, 1, 1).AddDays($value) } else { [datetime]::FromOADate($value) }
                $value = $date.ToString('yyyy-MM-dd', $culture)
            }
            $record[$index] = $value
        }
        if ($record[$definition.KeyIndex]) { $records.Add($record) }
    }

    if (!$records.Count) { throw "工作表「$($definition.Name)」没有可用记录。" }
    return @{ columns = $definition.Columns; rows = $records.ToArray() }
}

try {
    $source = (Resolve-Path -LiteralPath $WorkbookPath).ProviderPath
    $target = [IO.Path]::GetFullPath($OutputPath)
    if ($target -ieq $source) { throw '输出文件必须与 Excel 源文件分开。' }
    # 使用 Windows 扩展路径，兼容同步目录下的临时文件和原子替换。
    if ([IO.Path]::DirectorySeparatorChar -eq [char]92 -and !$target.StartsWith('\\?\')) {
        if ($target.StartsWith('\\')) {
            $target = '\\?\UNC\' + $target.Substring(2)
        } else {
            $target = '\\?\' + $target
        }
    }
    $file = [IO.File]::Open($source, 'Open', 'Read', 'ReadWrite')
    try {
        $archive = [IO.Compression.ZipArchive]::new($file, 'Read', $true)
        try {
            $workbook = Read-XmlPart $archive 'xl/workbook.xml'
            $relations = Read-XmlPart $archive 'xl/_rels/workbook.xml.rels'
            $prefixes = Get-XmlNamespaces $workbook
            $relationPrefixes = Get-XmlNamespaces $relations
            $properties = $workbook.SelectSingleNode('/s:workbook/s:workbookPr', $prefixes)
            $date1904 = $null -ne $properties -and $properties.GetAttribute('date1904') -in @('1', 'true')

            $paths = @{}
            $workbookUri = [uri]'https://workbook.invalid/xl/workbook.xml'
            foreach ($relation in $relations.SelectNodes('/r:Relationships/r:Relationship', $relationPrefixes)) {
                if (!$relation.GetAttribute('Type').EndsWith('/worksheet')) { continue }
                $part = [uri]::new($workbookUri, $relation.GetAttribute('Target'))
                if ($part.Host -ne $workbookUri.Host) { throw '工作表引用了外部地址。' }
                $paths[$relation.GetAttribute('Id')] = [uri]::UnescapeDataString($part.AbsolutePath.TrimStart('/'))
            }
            $sheets = @{}
            foreach ($sheet in $workbook.SelectNodes('/s:workbook/s:sheets/s:sheet', $prefixes)) {
                $id = $sheet.GetAttribute('id', $documentRelationsNs)
                if ($paths.ContainsKey($id)) { $sheets[$sheet.GetAttribute('name')] = $paths[$id] }
            }

            $sharedStrings = [Collections.Generic.List[string]]::new()
            if ($null -ne $archive.GetEntry('xl/sharedStrings.xml')) {
                $strings = Read-XmlPart $archive 'xl/sharedStrings.xml'
                $stringPrefixes = Get-XmlNamespaces $strings
                foreach ($item in $strings.SelectNodes('/s:sst/s:si', $stringPrefixes)) {
                    $sharedStrings.Add((Read-SpreadsheetText $item $stringPrefixes))
                }
            }

            $tables = [ordered]@{
                results = @{
                    Name = '参赛赛果'; KeyIndex = 0
                    Required = @('レース日付', '馬名', 'レース名', '着順', '赛事 ID', '赛驹 ID')
                    Columns = @('レース日付', '競馬場名', 'レース名', '馬名', '単勝', '騎手', '着順', '調教師', '性別', '馬主',
                        '马名（中文）', '马名（英文）', '赛事（中文）', '赛马娘可育成', '登场类型', '当届级别',
                        '马场（中文）', '名次状态', '赛事 ID', '赛驹 ID')
                }
                profiles = @{
                    Name = '赛驹'; KeyIndex = 0
                    Required = @('赛驹 ID', '马名（中文）', '马名（日文）', '赛马娘可育成', '登场类型')
                    Columns = @('赛驹 ID', '马名（中文）', '马名（日文）', '马名（英文）', '性别原值', '赛马娘可育成',
                        '登场类型', '其他中文名', '汉化版原名', '纯马娘版原名', '赛果日文异名', '角色（日文）', '角色（英文）', '角色（中文）')
                }
                events = @{
                    Name = '赛事'; KeyIndex = 0
                    Required = @('赛事 ID', '赛事（日文）', '赛事（中文）', '比赛日期')
                    Columns = @('赛事 ID', '赛事系列 ID', '比赛日期', '赛事（中文）', '赛事（日文）', '赛事（英文）',
                        '当届级别', '马场（中文）', '马场（英文）')
                }
            }
            $dataset = [ordered]@{}
            foreach ($key in $tables.Keys) {
                $dataset[$key] = Read-WorksheetTable $archive $sheets $sharedStrings $date1904 $tables[$key]
            }
        } finally {
            $archive.Dispose()
        }
    } finally {
        $file.Dispose()
    }

    # 只有全部工作表已读取且序列化成功后，才原子替换网页题库。
    $temp = "$target.$([guid]::NewGuid().ToString('N')).tmp"
    try {
        $json = ConvertTo-Json -InputObject $dataset -Depth 8 -Compress
        [IO.File]::WriteAllText($temp, "globalThis.raceWorkbook = $json;`n", [Text.UTF8Encoding]::new($false))
        if ([IO.File]::Exists($target)) {
            [IO.File]::Replace($temp, $target, [NullString]::Value)
        } else {
            [IO.File]::Move($temp, $target)
        }
    } finally {
        if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
    }
    Write-Host "网页题库已更新，导出 $($dataset.results.rows.Count) 条参赛赛果。刷新或双击打开「index.html」即可使用。"
} catch {
    [Console]::Error.WriteLine("更新网页题库失败：$($_.Exception.Message)")
    exit 1
}
