require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))
repository = 'https://github.com/PopLocker714/lynx-deep-links'

Pod::Spec.new do |s|
  s.name = 'LynxDeepLinks'
  s.version = package.fetch('version')
  s.summary = package.fetch('description')
  s.homepage = repository
  s.license = { :type => 'MIT', :file => '../LICENSE' }
  s.author = 'PopLocker714'
  s.source = { :git => "#{repository}.git", :tag => "v#{s.version}" }
  s.platform = :ios, '12.0'
  s.source_files = 'src/**/*.{h,m}'
  s.private_header_files = 'src/LynxDeepLinksInboxNotification.h'
  s.dependency 'Lynx'
end
