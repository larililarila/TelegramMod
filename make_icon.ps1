# Генерирует новую иконку Hao Messenger (призрак + самолётик) и все размеры:
# icon-1024/512/192, apple-touch-icon, favicon, иконки iOS-обёрток и desktop/icon.ico
# Запуск из корня репозитория:  powershell -File make_icon.ps1
# Мастер — icon-1024.png в корне; make_icon.py нарезает размеры из него же (PIL).
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = $PSScriptRoot
$S = 1024
function HtmlColor($html) { [System.Drawing.ColorTranslator]::FromHtml($html) }
function Pt($x, $y) { New-Object System.Drawing.Point($x, $y) }

$bmp = New-Object System.Drawing.Bitmap($S, $S)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

# --- фон: тёмный градиент + центральное свечение ---
$bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Point(0, 0)), (New-Object System.Drawing.Point($S, $S)),
    (HtmlColor '#0B1020'), (HtmlColor '#16204A'))
$g.FillRectangle($bgBrush, 0, 0, $S, $S)
$glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
$glowPath.AddEllipse(112, 92, 800, 800)
$glowBrush = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
$glowBrush.CenterColor = [System.Drawing.Color]::FromArgb(80, 64, 170, 255)
$glowBrush.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 64, 170, 255))
$g.FillEllipse($glowBrush, 112, 92, 800, 800)

# --- тень под призраком ---
foreach ($o in @(0, 1, 2)) {
    $shadow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(28, 0, 0, 0))
    $g.FillEllipse($shadow, 372 - $o * 14, 748 + $o * 6, 280 + $o * 28, 44)
    $shadow.Dispose()
}

# --- тело призрака: купол + волнистый низ ---
$left = 302; $right = 722; $bottomY = 735; $midY = 450
$ghost = New-Object System.Drawing.Drawing2D.GraphicsPath
$ghost.AddArc($left, 240, ($right - $left), 420, 180, 180)
$ghost.AddLine($right, $midY, $right, $bottomY)
$x = $right
for ($i = 0; $i -lt 4; $i++) {
    $x2 = $x - 105
    $ghost.AddBezier(
        (Pt $x $bottomY),
        (Pt ($x - 35) ($bottomY - 42)),
        (Pt ($x2 + 35) ($bottomY - 42)),
        (Pt $x2 $bottomY))
    $x = $x2
}
$ghost.AddLine($left, $bottomY, $left, $midY)
$ghost.CloseFigure()

$ghostBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Point($left, 240)), (New-Object System.Drawing.Point($right, $bottomY)),
    (HtmlColor '#38E1FF'), (HtmlColor '#8B5CF6'))
$g.FillPath($ghostBrush, $ghost)
$stroke = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(90, 255, 255, 255), 5)
$g.DrawPath($stroke, $ghost)

# --- блик на куполе (под обрезкой по силуэту) ---
$g.SetClip($ghost)
$state = $g.Save()
$g.TranslateTransform(428, 356)
$g.RotateTransform(-24)
$highlight = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(90, 255, 255, 255))
$g.FillEllipse($highlight, -100, -40, 200, 80)
$g.Restore($state)
$g.ResetClip()

# --- глаза и румянец ---
$eyeBrush = New-Object System.Drawing.SolidBrush((HtmlColor '#0B1020'))
$g.FillEllipse($eyeBrush, 455, 455, 36, 58)
$g.FillEllipse($eyeBrush, 533, 455, 36, 58)
$eyeHi = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 255, 255, 255))
$g.FillEllipse($eyeHi, 465, 468, 11, 11)
$g.FillEllipse($eyeHi, 543, 468, 11, 11)
$cheek = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(60, 255, 150, 200))
$g.FillEllipse($cheek, 398, 532, 56, 30)
$g.FillEllipse($cheek, 570, 532, 56, 30)

# --- пунктирный след самолётика по дуге вокруг призрака ---
for ($deg = -30; $deg -le 58; $deg += 7) {
    $t = ($deg + 30) / 88.0
    $r = 7 - [int](5 * $t)
    if ($r -lt 3) { $r = 3 }
    $rad = $deg * [Math]::PI / 180.0
    $cx = 512 + 368 * [Math]::Cos($rad)
    $cy = 500 + 368 * [Math]::Sin($rad)
    $alpha = [int](215 - 130 * $t)
    $dot = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb($alpha, 170, 230, 255))
    $g.FillEllipse($dot, [int]($cx - $r), [int]($cy - $r), $r * 2, $r * 2)
    $dot.Dispose()
}

# --- бумажный самолётик (верхний правый угол дуги) ---
function Pt($x, $y) { New-Object System.Drawing.Point($x, $y) }
$nose = (Pt 812 246); $tailL = (Pt 662 356); $inner = (Pt 716 388); $bottom = (Pt 750 462)
$planeShadow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(60, 0, 0, 0))
$g.FillPolygon($planeShadow, [System.Drawing.Point[]]@((Pt 820 258), (Pt 670 368), (Pt 724 400), (Pt 758 474)))
$white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
$g.FillPolygon($white, [System.Drawing.Point[]]@($nose, $tailL, $inner))
$facet = New-Object System.Drawing.SolidBrush((HtmlColor '#B9C8FF'))
$g.FillPolygon($facet, [System.Drawing.Point[]]@($nose, $inner, $bottom))

# --- мелкие звёздочки-блики ---
$sparkle = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(150, 255, 255, 255))
foreach ($p in @(@(196, 208, 13), @(838, 176, 10), @(168, 772, 11), @(860, 706, 12))) {
    $g.FillEllipse($sparkle, $p[0], $p[1], $p[2], $p[2])
}

$g.Dispose()

function New-ResizedBitmap($size) {
    $b = New-Object System.Drawing.Bitmap($size, $size)
    $gg = [System.Drawing.Graphics]::FromImage($b)
    $gg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $gg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $gg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $gg.DrawImage($bmp, 0, 0, $size, $size)
    $gg.Dispose()
    return $b
}

function Save-Resized($size, $relPath) {
    $full = Join-Path $root $relPath
    $dir = Split-Path -Parent $full
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    $b = New-ResizedBitmap $size
    $b.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
    $b.Dispose()
    Write-Host "  $relPath ($size)"
}

Write-Host "Иконка: призрак + самолётик"
$bmp.Save((Join-Path $root 'icon-1024.png'), [System.Drawing.Imaging.ImageFormat]::Png)

Save-Resized 512 'icon-512.png'
Save-Resized 192 'icon-192.png'
Save-Resized 180 'apple-touch-icon.png'
Save-Resized 64  'favicon.png'
Save-Resized 512 'client/public/icon-512.png'
Save-Resized 192 'client/public/icon-192.png'
Save-Resized 180 'client/public/apple-touch-icon.png'
Save-Resized 64  'client/public/favicon.png'
Save-Resized 512 'direct/icon-512.png'
Save-Resized 192 'direct/icon-192.png'
Save-Resized 180 'direct/apple-touch-icon.png'
Save-Resized 64  'direct/favicon.png'
Save-Resized 512 'iphone-wrapper/Sources/WebApp/icon-512.png'
Save-Resized 192 'iphone-wrapper/Sources/WebApp/icon-192.png'
Save-Resized 180 'iphone-wrapper/Sources/WebApp/apple-touch-icon.png'
Save-Resized 64  'iphone-wrapper/Sources/WebApp/favicon.png'
Save-Resized 1024 'iphone-wrapper/Sources/Assets.xcassets/AppIcon.appiconset/Icon-1024.png'
Save-Resized 1024 'Sources/Assets.xcassets/AppIcon.appiconset/Icon-1024.png'

# --- desktop/icon.ico: PNG-в-ICO с несколькими размерами ---
function Get-PngBytes($size) {
    $b = New-ResizedBitmap $size
    $ms = New-Object System.IO.MemoryStream
    $b.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $b.Dispose()
    $bytes = $ms.ToArray()
    $ms.Dispose()
    return $bytes
}
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$images = @{}
foreach ($s in $sizes) { $images[$s] = Get-PngBytes $s }
$icoPath = Join-Path $root 'desktop/icon.ico'
$fs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
foreach ($s in $sizes) {
    $bw.Write([byte]($s % 256)); $bw.Write([byte]($s % 256))
    $bw.Write([byte]0); $bw.Write([byte]0)
    $bw.Write([uint16]1); $bw.Write([uint16]32)
    $bw.Write([uint32]$images[$s].Length); $bw.Write([uint32]$offset)
    $offset += $images[$s].Length
}
foreach ($s in $sizes) { $bw.Write($images[$s]) }
$bw.Dispose(); $fs.Dispose()
Write-Host "  desktop/icon.ico"

$bmp.Dispose()
Write-Host "Готово."
