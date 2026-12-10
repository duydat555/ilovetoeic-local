Pod::Spec.new do |s|
 s.name = 'ToeicNative'
 s.version = '0.1.0'
 s.summary = 'Local iOS accessibility and study feedback bridge'
 s.description = 'Native Apple capabilities and haptic feedback for ILOVETOEIC.'
 s.author = 'ILOVETOEIC'
 s.homepage = 'https://github.com/duydat555/ilovetoeic-local'
 s.license = { :type => 'Private' }
 s.platforms = { :ios => '16.4' }
 s.source = { :git => '' }
 s.static_framework = true
 s.dependency 'ExpoModulesCore'
 s.swift_version = '5.9'
 s.source_files = '**/*.{h,m,mm,swift}'
end
