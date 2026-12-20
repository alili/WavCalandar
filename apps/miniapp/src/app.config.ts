export default defineAppConfig({
  pages: [
    'pages/studios/index',
    'pages/bookings/index',
    'pages/profile/index',
    'pages/studio-detail/index',
    'pages/booking-create/index',
    'pages/booking-detail/index',
    'pages/programs/index',
    'pages/hosts/index',
  ],
  window: {
    backgroundTextStyle: 'dark',
    navigationBarBackgroundColor: '#ffffff',
    navigationBarTitleText: 'WavCalandar 录音间预约',
    navigationBarTextStyle: 'black',
    backgroundColor: '#f8fafc',
  },
  tabBar: {
    color: '#64748b',
    selectedColor: '#4f46e5',
    backgroundColor: '#ffffff',
    borderStyle: 'black',
    list: [
      {
        pagePath: 'pages/studios/index',
        text: '录音间',
      },
      {
        pagePath: 'pages/bookings/index',
        text: '我的预约',
      },
      {
        pagePath: 'pages/profile/index',
        text: '我的',
      },
    ],
  },
});
